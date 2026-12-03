"""API MerKora GDJ pour les Actions ChatGPT.

Ce service est isolé de l'application Next.js. Il utilise SQLite de démonstration
et ne synchronise pas encore les projets avec la base de données de production.
Ne pas y enregistrer de données clients réelles avant raccordement à PostgreSQL/Supabase.
"""
import os
import secrets
import sqlite3
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal, Optional

from fastapi import Depends, FastAPI, Header, HTTPException, Query
from pydantic import BaseModel, Field, field_validator

API_KEY = os.environ.get("MERKORA_API_KEY", "")
if API_KEY and len(API_KEY) < 30:
    raise RuntimeError("MERKORA_API_KEY doit contenir au moins 30 caractères.")
SERVER_URL = os.environ.get("SERVER_URL", "http://localhost:8000").rstrip("/")
DB_PATH = os.environ.get("DB_PATH", "merkora.db")

StatutProjet = Literal[
    "nouveau", "devis_envoye", "paye", "en_fabrication", "verification", "livre"
]
StatutModifiableParIA = Literal[
    "nouveau", "devis_envoye", "en_fabrication", "verification", "livre"
]

app = FastAPI(
    title="MerKora GDJ — API Actions",
    description=(
        "Actions autorisées à ChatGPT : créer, consulter et mettre à jour les projets "
        "et enregistrer un devis. La validation du paiement reste exclusivement humaine."
    ),
    version="1.0.1",
    servers=[{"url": SERVER_URL}],
)


def db():
    """Ouvre une connexion SQLite avec résultats accessibles par nom de colonne."""
    path = Path(DB_PATH)
    path.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(str(path), timeout=10)
    con.row_factory = sqlite3.Row
    return con


def init_db():
    with closing(db()) as con:
        con.execute("""
            CREATE TABLE IF NOT EXISTS projets (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                titre TEXT NOT NULL,
                client TEXT,
                telephone TEXT,
                probleme TEXT,
                solution TEXT,
                type_projet TEXT,
                statut TEXT NOT NULL DEFAULT 'nouveau',
                devis_montant INTEGER,
                devis_details TEXT,
                cree_le TEXT NOT NULL
            )
        """)
        con.commit()


init_db()


def verifier_cle(x_api_key: str = Header(default="", alias="X-API-Key")):
    if not API_KEY or not secrets.compare_digest(x_api_key, API_KEY):
        raise HTTPException(status_code=401, detail="Clé API invalide")


class NouveauProjet(BaseModel):
    titre: str = Field(..., min_length=1, max_length=180, description="Titre du projet")
    client: Optional[str] = Field(None, max_length=180, description="Nom du client")
    telephone: Optional[str] = Field(None, max_length=40, description="Téléphone du client")
    probleme: Optional[str] = Field(None, max_length=5000, description="Problème à résoudre")
    solution: Optional[str] = Field(None, max_length=5000, description="Solution imaginée")
    type_projet: Optional[Literal["site", "plateforme", "application"]] = None

    @field_validator("titre")
    @classmethod
    def titre_non_vide(cls, value: str):
        value = value.strip()
        if not value:
            raise ValueError("Le titre du projet ne peut pas être vide.")
        return value


class NouveauDevis(BaseModel):
    montant: int = Field(..., gt=0, le=2_000_000_000, description="Montant en FCFA")
    details: Optional[str] = Field(None, max_length=10000, description="Contenu du devis")


class NouveauStatut(BaseModel):
    statut: StatutModifiableParIA = Field(
        ...,
        description=(
            "Statut autorisé. La validation du paiement et le statut payé "
            "restent réservés à l'administrateur humain."
        ),
    )


@app.post(
    "/projets",
    operation_id="creerProjet",
    summary="Créer un nouveau projet client",
    dependencies=[Depends(verifier_cle)],
)
def creer_projet(p: NouveauProjet):
    with closing(db()) as con:
        cur = con.execute(
            """INSERT INTO projets
               (titre, client, telephone, probleme, solution, type_projet, cree_le)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (
                p.titre, p.client, p.telephone, p.probleme, p.solution,
                p.type_projet, datetime.now(timezone.utc).isoformat(),
            ),
        )
        con.commit()
        return {"id": cur.lastrowid, "statut": "nouveau", "message": f"Projet « {p.titre} » créé"}


@app.get(
    "/projets",
    operation_id="listerProjets",
    summary="Lister les projets, avec filtre facultatif par statut",
    dependencies=[Depends(verifier_cle)],
)
def lister_projets(
    statut: Optional[StatutProjet] = Query(default=None),
    limite: int = Query(default=50, ge=1, le=200),
):
    with closing(db()) as con:
        if statut:
            rows = con.execute(
                "SELECT * FROM projets WHERE statut = ? ORDER BY id DESC LIMIT ?",
                (statut, limite),
            ).fetchall()
        else:
            rows = con.execute(
                "SELECT * FROM projets ORDER BY id DESC LIMIT ?", (limite,)
            ).fetchall()
    return [dict(row) for row in rows]


@app.get(
    "/projets/{projet_id}",
    operation_id="voirProjet",
    summary="Voir le détail d'un projet",
    dependencies=[Depends(verifier_cle)],
)
def voir_projet(projet_id: int):
    with closing(db()) as con:
        row = con.execute(
            "SELECT * FROM projets WHERE id = ?", (projet_id,)
        ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Projet introuvable")
    return dict(row)


@app.post(
    "/projets/{projet_id}/devis",
    operation_id="genererDevis",
    summary="Enregistrer le devis d'un projet",
    dependencies=[Depends(verifier_cle)],
)
def generer_devis(projet_id: int, devis: NouveauDevis):
    with closing(db()) as con:
        cur = con.execute(
            """UPDATE projets
               SET devis_montant = ?, devis_details = ?, statut = 'devis_envoye'
               WHERE id = ?""",
            (devis.montant, devis.details, projet_id),
        )
        con.commit()
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Projet introuvable")
    return {
        "id": projet_id,
        "statut": "devis_envoye",
        "montant_fcfa": devis.montant,
        "message": "Devis enregistré. Son envoi contractuel et sa validation restent sous contrôle humain.",
    }


@app.patch(
    "/projets/{projet_id}/statut",
    operation_id="changerStatut",
    summary="Changer le statut autorisé d'un projet",
    dependencies=[Depends(verifier_cle)],
)
def changer_statut(projet_id: int, statut: NouveauStatut):
    with closing(db()) as con:
        cur = con.execute(
            "UPDATE projets SET statut = ? WHERE id = ?",
            (statut.statut, projet_id),
        )
        con.commit()
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Projet introuvable")
    return {"id": projet_id, "statut": statut.statut}


@app.get("/", include_in_schema=False)
def accueil():
    return {"service": "MerKora GDJ — API Actions", "etat": "en ligne"}
