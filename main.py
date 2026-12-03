"""
API MerKora : permet a ChatGPT (Actions d'un GPT personnalise) d'agir dans MerKora.

Installation :   pip install -r requirements.txt
Variables :      MERKORA_API_KEY = une longue cle secrete
                 SERVER_URL      = https://ton-domaine.com  (URL publique HTTPS)
Lancement :      uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}
Schema ChatGPT : https://ton-domaine.com/openapi.json
"""
import os
import secrets
import sqlite3
from datetime import datetime, timezone
from typing import Literal, Optional

from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

API_KEY = os.environ.get("MERKORA_API_KEY", "")
SERVER_URL = os.environ.get("SERVER_URL", "http://localhost:8000")
DB_PATH = os.environ.get("DB_PATH", "merkora.db")

STATUTS = ["nouveau", "devis_envoye", "paye", "en_fabrication",
           "verification", "livre"]

app = FastAPI(
    title="MerKora API",
    description="Actions que ChatGPT peut effectuer dans MerKora GDJ.",
    version="1.0.0",
    servers=[{"url": SERVER_URL}],
)


# ---------- Base de donnees ----------
def db():
    con = sqlite3.connect(DB_PATH)
    con.row_factory = sqlite3.Row
    return con


def init_db():
    with db() as con:
        con.execute("""
            CREATE TABLE IF NOT EXISTS projets (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                titre TEXT NOT NULL,
                client TEXT,
                telephone TEXT,
                probleme TEXT,
                solution TEXT,
                type_projet TEXT,
                statut TEXT DEFAULT 'nouveau',
                devis_montant INTEGER,
                devis_details TEXT,
                cree_le TEXT
            )""")


init_db()


# ---------- Securite ----------
def verifier_cle(x_api_key: str = Header(default="", alias="X-API-Key")):
    if not API_KEY or not secrets.compare_digest(x_api_key, API_KEY):
        raise HTTPException(status_code=401, detail="Cle API invalide")


# ---------- Modeles ----------
class NouveauProjet(BaseModel):
    titre: str = Field(..., min_length=1, max_length=180, description="Titre du projet")
    client: Optional[str] = Field(None, max_length=180, description="Nom du client")
    telephone: Optional[str] = Field(None, max_length=40, description="Telephone du client")
    probleme: Optional[str] = Field(None, max_length=5000, description="Probleme a resoudre")
    solution: Optional[str] = Field(None, max_length=5000, description="Solution imaginee")
    type_projet: Optional[Literal["site", "plateforme", "application"]] = None


class NouveauDevis(BaseModel):
    montant: int = Field(..., gt=0, description="Montant en FCFA")
    details: Optional[str] = Field(None, max_length=10000, description="Contenu du devis")


class NouveauStatut(BaseModel):
    statut: Literal["nouveau", "devis_envoye", "en_fabrication",
                    "verification", "livre"] = Field(
        ..., description="Nouveau statut. La validation du paiement reste reservee a l'administrateur humain.")


# ---------- Actions ----------
@app.post("/projets", operation_id="creerProjet",
          summary="Creer un nouveau projet client",
          dependencies=[Depends(verifier_cle)])
def creer_projet(p: NouveauProjet):
    with db() as con:
        cur = con.execute(
            """INSERT INTO projets
               (titre, client, telephone, probleme, solution, type_projet, cree_le)
               VALUES (?,?,?,?,?,?,?)""",
            (p.titre.strip(), p.client, p.telephone, p.probleme, p.solution,
             p.type_projet, datetime.now(timezone.utc).isoformat()))
        return {"id": cur.lastrowid, "statut": "nouveau",
                "message": f"Projet '{p.titre}' cree"}


@app.get("/projets", operation_id="listerProjets",
         summary="Lister les projets (filtre optionnel par statut)",
         dependencies=[Depends(verifier_cle)])
def lister_projets(statut: Optional[Literal["nouveau", "devis_envoye", "paye",
                                           "en_fabrication", "verification", "livre"]] = None):
    with db() as con:
        if statut:
            rows = con.execute(
                "SELECT * FROM projets WHERE statut=? ORDER BY id DESC",
                (statut,)).fetchall()
        else:
            rows = con.execute(
                "SELECT * FROM projets ORDER BY id DESC").fetchall()
    return [dict(r) for r in rows]


@app.get("/projets/{projet_id}", operation_id="voirProjet",
         summary="Voir le detail d'un projet",
         dependencies=[Depends(verifier_cle)])
def voir_projet(projet_id: int):
    with db() as con:
        r = con.execute("SELECT * FROM projets WHERE id=?",
                        (projet_id,)).fetchone()
    if not r:
        raise HTTPException(404, "Projet introuvable")
    return dict(r)


@app.post("/projets/{projet_id}/devis", operation_id="genererDevis",
          summary="Enregistrer le devis d'un projet",
          dependencies=[Depends(verifier_cle)])
def generer_devis(projet_id: int, d: NouveauDevis):
    with db() as con:
        cur = con.execute(
            """UPDATE projets SET devis_montant=?, devis_details=?,
               statut='devis_envoye' WHERE id=?""",
            (d.montant, d.details, projet_id))
        if cur.rowcount == 0:
            raise HTTPException(404, "Projet introuvable")
    return {"id": projet_id, "statut": "devis_envoye",
            "montant_fcfa": d.montant}


@app.patch("/projets/{projet_id}/statut", operation_id="changerStatut",
           summary="Changer le statut d'un projet",
           dependencies=[Depends(verifier_cle)])
def changer_statut(projet_id: int, s: NouveauStatut):
    with db() as con:
        cur = con.execute("UPDATE projets SET statut=? WHERE id=?",
                          (s.statut, projet_id))
        if cur.rowcount == 0:
            raise HTTPException(404, "Projet introuvable")
    return {"id": projet_id, "statut": s.statut}


@app.get("/", include_in_schema=False)
def accueil():
    return {"service": "MerKora API", "etat": "en ligne"}
