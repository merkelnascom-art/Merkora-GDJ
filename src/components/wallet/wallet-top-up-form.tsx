"use client";

import { useEffect, useState } from "react";
import { buildFedaPayMerchantUssdCode } from "@/lib/payments/fedapay-ussd";

const inputStyle: React.CSSProperties = { width: "100%", boxSizing: "border-box", border: "1px solid #d8e2e5", borderRadius: 9, padding: "11px 12px", color: "#173642", background: "#fff", fontSize: 13 };
const labelStyle: React.CSSProperties = { display: "grid", gap: 6, color: "#526b74", fontSize: 12, fontWeight: 700 };
const QR_PAYMENT_URL = "https://pos.fedapay.com/pay/51251";

function money(value: number) { return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(value); }

export function WalletTopUpForm() {
  const [method, setMethod] = useState<"fedapay" | "feexpay" | "qr" | "ussd" | "monniz">("fedapay");
  const [amount, setAmount] = useState("250");
  const [reference, setReference] = useState("");
  const [payerName, setPayerName] = useState("");
  const [feexpayPhone, setFeexpayPhone] = useState("");
  const [feexpayNetwork, setFeexpayNetwork] = useState<"MTN" | "MOOV" | "CELTIIS BJ">("MTN");
  const [feexpayPayinId, setFeexpayPayinId] = useState("");
  const [feexpayReference, setFeexpayReference] = useState("");
  const [feexpayStatus, setFeexpayStatus] = useState("");
  const [feexpayIdempotencyKey, setFeexpayIdempotencyKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [directBusy, setDirectBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [requests, setRequests] = useState<Array<{id:string; payment_method:string; amount_xof:number; amount_gdj:number; status:string; review_note:string|null; external_reference?:string; created_at:string}>>([]);
  const amountXof = Number(amount);
  const validAmount = Number.isSafeInteger(amountXof) && amountXof >= 250 && amountXof <= 1000000000;
  const amountGdj = validAmount ? amountXof * 4 : 0;
  const ussdCode = validAmount ? buildFedaPayMerchantUssdCode(amountXof) : "";

  async function refreshRequests() {
    try {
      const response = await fetch("/api/wallet/topups", { cache: "no-store" });
      const body = await response.json().catch(() => ({}));
      if (response.ok) setRequests(Array.isArray(body.requests) ? body.requests : []);
    } catch { /* history remains non-blocking */ }
  }
  async function refreshFeexpayPayin() {
    try {
      const response = await fetch("/api/payments/feexpay", { cache: "no-store" });
      const body = await response.json().catch(() => ({}));
      if (response.ok && body.payin) {
        setFeexpayPayinId(String(body.payin.payinId ?? ""));
        setFeexpayReference(String(body.payin.reference ?? ""));
        setFeexpayStatus(String(body.payin.status ?? "PENDING"));
      }
    } catch { /* recovery is optional; the user can still use the payment history */ }
  }
  useEffect(() => { void refreshRequests(); void refreshFeexpayPayin(); }, []);

  async function copyUssdCode() {
    try {
      await navigator.clipboard.writeText(ussdCode);
      setNotice("Code USSD copié. Ouvre le composeur téléphonique pour le composer.");
    } catch {
      setNotice("Copie indisponible sur cet appareil. Tu peux composer le code affiché manuellement.");
    }
  }

  async function payDirect() {
    setError(""); setNotice("");
    if (!validAmount) { setError("Le montant minimum est de 250 FCFA."); return; }
    setDirectBusy(true);
    try {
      const response = await fetch("/api/payments/fedapay", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountXof, idempotencyKey: crypto.randomUUID() }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Impossible de préparer le paiement FedaPay.");
      if (body.alreadyPaid) { setNotice("Cette recharge est déjà confirmée. Actualise ton portefeuille."); return; }
      if (!/^https:\/\//i.test(String(body.checkoutUrl ?? ""))) throw new Error("Lien de paiement FedaPay invalide.");
      window.location.assign(body.checkoutUrl);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Paiement indisponible."); }
    finally { setDirectBusy(false); }
  }

  async function startFeexpayTopup() {
    setError(""); setNotice("");
    if (!validAmount) { setError("Le montant minimum est de 250 FCFA."); return; }
    if (!/^((01\\d{8})|(22901\\d{8})|(229\\d{8}))$/.test(feexpayPhone.replace(/[\\s().+-]/g, ""))) {
      setError("Saisis un numéro béninois valide. En sandbox, utilise le numéro de test fourni pour l’opérateur.");
      return;
    }
    setDirectBusy(true);
    const idempotencyKey = feexpayIdempotencyKey || crypto.randomUUID();
    setFeexpayIdempotencyKey(idempotencyKey);
    try {
      const response = await fetch("/api/payments/feexpay", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ purpose: "wallet_topup", amountXof, phoneNumber: feexpayPhone, network: feexpayNetwork, idempotencyKey }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Impossible de démarrer le paiement FeexPay.");
      setFeexpayPayinId(String(body.payinId ?? ""));
      setFeexpayReference(String(body.reference ?? ""));
      setFeexpayStatus(String(body.status ?? "PENDING"));
      setNotice("Demande " + feexpayNetwork + " envoyée. Confirme le paiement sur ton téléphone, puis vérifie son statut ici.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Paiement FeexPay indisponible.");
    } finally { setDirectBusy(false); }
  }

  async function checkFeexpayTopup() {
    if (!feexpayPayinId) return;
    setDirectBusy(true); setError("");
    try {
      const response = await fetch("/api/payments/feexpay/status", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payinId: feexpayPayinId }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Le statut FeexPay n'a pas pu être vérifié.");
      setFeexpayStatus(String(body.status ?? "PENDING"));
      if (body.settlement === "settled") {
        setNotice("Paiement confirmé par FeexPay. Ton portefeuille a été crédité de " + money(amountGdj) + " GDJ.");
        setFeexpayPayinId(""); setFeexpayReference(""); setFeexpayPhone(""); setFeexpayIdempotencyKey("");
        window.location.reload();
      } else if (body.status === "FAILED") {
        setNotice("Le paiement a échoué. Aucun GDJ n'a été crédité. Tu peux recommencer avec une nouvelle demande.");
        setFeexpayPayinId(""); setFeexpayIdempotencyKey("");
      } else {
        setNotice("Paiement toujours en attente. Valide la demande sur ton téléphone, puis vérifie à nouveau.");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Vérification du statut impossible.");
    } finally { setDirectBusy(false); }
  }

  async function submitMerchantPayment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setNotice("");
    if (!validAmount) { setError("Le montant minimum est de 250 FCFA."); return; }
    if (reference.trim().length < 3 || payerName.trim().length < 2) { setError("La référence FedaPay et le nom du payeur sont obligatoires."); return; }
    setBusy(true);
    try {
      const response = await fetch("/api/payments/fedapay/merchant-topup", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference: reference.trim(), payerName: payerName.trim() }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Le paiement n'a pas pu être rapproché.");
      setNotice("Paiement vérifié. " + money(Number(body.amountXof)) + " FCFA · " + money(Number(body.amountGdj)) + " GDJ ont été crédités à ton portefeuille.");
      setReference(""); setPayerName(""); void refreshRequests();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Vérification impossible."); }
    finally { setBusy(false); }
  }

  async function submitMonnizPayment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setNotice("");
    if (!validAmount) { setError("Le montant minimum est de 250 FCFA."); return; }
    if (reference.trim().length < 3 || payerName.trim().length < 2) { setError("La référence Monniz et le nom du payeur sont obligatoires."); return; }
    setBusy(true);
    try {
      const response = await fetch("/api/payments/monniz", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ purpose: "wallet_topup", amountXof, payerName: payerName.trim(), reference: reference.trim(), idempotencyKey: crypto.randomUUID() }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "La demande Monniz n'a pas pu être envoyée.");
      setNotice("Demande envoyée. Ton paiement Monniz est en attente de vérification manuelle par MerKora. Tu seras crédité après validation de la référence, du nom et du montant.");
      setReference(""); setPayerName(""); void refreshRequests();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Envoi de la demande impossible."); }
    finally { setBusy(false); }
  }

  return (
    <section style={{ maxWidth: 980, margin: "0 auto 2rem", padding: "clamp(18px,3vw,26px)", borderRadius: 18, border: "1px solid #dce6ec", background: "#fff", color: "#173b4b" }}>
      <div style={{ color: "#b28c4e", fontSize: 10, fontWeight: 800, letterSpacing: 1.5 }}>PORTEFEUILLE · RECHARGEMENT SÉCURISÉ</div>
      <h2 style={{ margin: "7px 0", fontSize: 22 }}>Acheter des GDJ</h2>
      <p style={{ margin: "0 0 18px", color: "#687f8d", fontSize: 13, lineHeight: 1.65 }}>Choisis FedaPay, FeexPay (MTN, Moov ou Celtiis Bénin) ou Monniz. FeexPay vérifie le statut auprès du prestataire avant tout crédit.</p>

      <label style={labelStyle}>Montant à recharger (FCFA)
        <input required type="number" min="250" max="1000000000" step="1" value={amount} onChange={e => setAmount(e.target.value)} style={inputStyle}/>
      </label>
      <div style={{ margin: "10px 0 18px", padding: 12, borderRadius: 10, background: "#f1f8f5" }}>
        <span style={{ display: "block", color: "#688078", fontSize: 10 }}>CRÉDIT GDJ PRÉVU</span>
        <strong style={{ fontSize: 20, color: "#176b58" }}>{validAmount ? money(amountGdj) : "—"} GDJ</strong>
        <span style={{ display: "block", color: "#688078", fontSize: 10 }}>1 FCFA = 4 GDJ</span>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,190px),1fr))", gap: 10, marginBottom: 16 }}>
        {([
          ["fedapay","FedaPay direct","MTN · Moov · Celtiis · cartes selon disponibilité"],
          ["feexpay","FeexPay V2","MTN · Moov · Celtiis Bénin"],
          ["qr","QR marchand","Scanner le QR FedaPay marchand"],
          ["ussd","Code USSD","Paiement depuis le téléphone"],
          ["monniz","Monniz sécurisé","QR marchand · validation manuelle"],
        ] as const).map(([key,title,description]) => (
          <button key={key} type="button" onClick={() => {setMethod(key);setError("");setNotice("");}} aria-pressed={method===key} style={{ textAlign:"left", border:method===key?"2px solid #176b58":"1px solid #d8e2e5", borderRadius:12, padding:13, background:method===key?"#f1f8f5":"#fff", color:"#173b4b", cursor:"pointer" }}>
            <strong style={{display:"block",fontSize:14}}>{title}</strong><span style={{display:"block",marginTop:5,fontSize:11,color:"#70848b"}}>{description}</span>
          </button>
        ))}
      </div>

      {method === "feexpay" && <div style={{padding:15,borderRadius:12,background:"#f5f7f9",display:"grid",gap:12}}>
        <strong>Paiement Mobile Money · FeexPay V2</strong>
        <p style={{fontSize:12,lineHeight:1.6,color:"#687f8d",margin:0}}>Choisis ton réseau puis saisis le numéro associé. FeexPay enverra une demande de paiement sur ton téléphone. Le crédit GDJ intervient uniquement après confirmation serveur.</p>
        <label style={labelStyle}>Réseau Mobile Money Bénin\n          <select value={feexpayNetwork} disabled={!!feexpayPayinId || directBusy} onChange={e=>setFeexpayNetwork(e.target.value as "MTN" | "MOOV" | "CELTIIS BJ")} style={inputStyle}>\n            <option value="MTN">MTN Bénin</option>\n            <option value="MOOV">Moov Bénin</option>\n            <option value="CELTIIS BJ">Celtiis Bénin</option>\n          </select>\n        </label>\n        <label style={labelStyle}>Numéro béninois
          <input value={feexpayPhone} onChange={e=>setFeexpayPhone(e.target.value)} inputMode="tel" placeholder="01XXXXXXXX ou 22901XXXXXXXX" style={inputStyle}/>
        </label>
        <button type="button" disabled={!validAmount||directBusy||!!feexpayPayinId} onClick={()=>void startFeexpayTopup()} style={{width:"100%",border:0,borderRadius:9,padding:13,background:"#176b58",color:"#fff",fontWeight:800,cursor:"pointer"}}>{directBusy?"Préparation…":{"Envoyer la demande " + feexpayNetwork}}</button>
        {feexpayPayinId && <div style={{padding:12,borderRadius:10,background:"#fff",border:"1px solid #dce6ec"}}>
          <div style={{fontSize:11,color:"#687f8d"}}>Référence FeexPay : <strong>{feexpayReference || "en cours d'attribution"}</strong></div>
          <div style={{fontSize:12,marginTop:5,color:"#173b4b"}}>Statut : <strong>{feexpayStatus || "PENDING"}</strong></div>
          <button type="button" disabled={directBusy} onClick={()=>void checkFeexpayTopup()} style={{marginTop:10,width:"100%",border:0,borderRadius:9,padding:12,background:"#176b58",color:"#fff",fontWeight:800,cursor:"pointer"}}>{directBusy?"Vérification…":"Vérifier le paiement"}</button>
        </div>}
      </div>}

      {method === "fedapay" && <div style={{padding:15,borderRadius:12,background:"#f5f7f9"}}>
        <strong>Paiement sécurisé FedaPay</strong>
        <p style={{fontSize:12,lineHeight:1.6,color:"#687f8d"}}>Tu seras redirigé vers la page FedaPay. Choisis l'opérateur disponible, saisis ton propre numéro et valide sur ton téléphone. Le portefeuille est crédité uniquement après confirmation serveur.</p>
        <button type="button" disabled={!validAmount||directBusy} onClick={()=>void payDirect()} style={{width:"100%",border:0,borderRadius:9,padding:13,background:"#176b58",color:"#fff",fontWeight:800,cursor:"pointer"}}>{directBusy?"Préparation…":"Continuer avec FedaPay"}</button>
      </div>}

      {method === "qr" && <div style={{padding:15,borderRadius:12,background:"#f5f7f9",textAlign:"center"}}>
        <strong>QR marchand FedaPay · GDJ</strong>
        <p style={{fontSize:12,color:"#687f8d",lineHeight:1.6}}>Scanne ce QR bleu avec ton téléphone ou un autre appareil, puis règle exactement {validAmount?money(amountXof):"—"} FCFA sur la page marchande FedaPay.</p>
        <img src="/images/fedapay-merchant-qr.svg" alt="QR code bleu du compte marchand FedaPay MerKora" width="260" height="260" style={{display:"block",width:"min(100%,260px)",height:"auto",margin:"12px auto",borderRadius:12,background:"#fff",padding:8}}/>
        <a href={QR_PAYMENT_URL} target="_blank" rel="noreferrer" style={{display:"inline-block",padding:"12px 18px",borderRadius:9,background:"#176b58",color:"#fff",fontWeight:800,fontSize:12,textDecoration:"none"}}>Ouvrir la page de paiement marchand ↗</a>
        <p style={{fontSize:10,color:"#71848b",marginBottom:0}}>Après paiement, reviens ici et saisis la référence FedaPay et le nom du payeur.</p>
      </div>}

      {method === "ussd" && <div style={{padding:15,borderRadius:12,background:"#f5f7f9"}}>
        <strong>Code USSD marchand FedaPay</strong>
        <p style={{fontSize:12,color:"#687f8d",lineHeight:1.6}}>Le montant choisi est automatiquement inséré dans le code marchand. Vérifie le montant avant de composer le code sur ton téléphone.</p>
        <div style={{padding:14,borderRadius:10,background:"#fff",textAlign:"center",border:"1px solid #dce6ec"}}>
          <div style={{fontSize:10,color:"#71848b",fontWeight:800,letterSpacing:1}}>CODE À COMPOSER</div>
          <code style={{display:"block",marginTop:8,fontSize:"clamp(17px,4vw,22px)",fontWeight:900,color:"#176b58",overflowWrap:"anywhere"}}>{validAmount ? ussdCode : "Montant invalide"}</code>
          <div style={{marginTop:8,fontSize:12,fontWeight:700,color:"#173b4b"}}>Montant : {validAmount?money(amountXof):"—"} FCFA</div>
        </div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:9,marginTop:10}}>
          <button type="button" disabled={!validAmount} onClick={() => void copyUssdCode()} style={{border:"1px solid #176b58",borderRadius:9,padding:11,background:"#fff",color:"#176b58",fontWeight:800,fontSize:12,cursor:"pointer"}}>Copier le code USSD</button>
          <a href={validAmount ? `tel:${ussdCode.replace("#","%23")}` : undefined} aria-disabled={!validAmount} style={{display:"block",textAlign:"center",padding:11,borderRadius:9,background:validAmount?"#176b58":"#aab6c2",color:"#fff",fontWeight:800,fontSize:12,textDecoration:"none",pointerEvents:validAmount?"auto":"none"}}>Ouvrir le composeur</a>
        </div>
        <p style={{fontSize:10,color:"#71848b",marginBottom:0}}>Après validation du paiement, reviens ici et saisis la référence FedaPay ainsi que le nom du payeur. MerKora vérifie la transaction avant tout crédit GDJ.</p>
      </div>}
      {(method === "qr" || method === "ussd") && <form onSubmit={submitMerchantPayment} style={{display:"grid",gap:12,marginTop:16}}>
        <div style={{fontSize:12,fontWeight:800,color:"#176b58"}}>Confirmer mon paiement</div>
        <label style={labelStyle}>Référence exacte de la transaction FedaPay
          <input required value={reference} onChange={e=>setReference(e.target.value)} maxLength={120} placeholder="Référence reçue par SMS" style={inputStyle}/>
        </label>
        <label style={labelStyle}>Nom du payeur tel qu'affiché lors du paiement
          <input required value={payerName} onChange={e=>setPayerName(e.target.value)} maxLength={160} placeholder="Nom et prénom du payeur" style={inputStyle}/>
        </label>
        <button type="submit" disabled={busy||!validAmount} style={{border:0,borderRadius:9,padding:13,background:"#176b58",color:"#fff",fontWeight:800,cursor:"pointer"}}>{busy?"Vérification FedaPay…":"Vérifier et créditer mon portefeuille"}</button>
      </form>}

      {method === "monniz" && <div style={{padding:15,borderRadius:12,background:"#f5f7f9",textAlign:"center"}}>
        <strong>Paiement sécurisé Monniz · MerKora GDJ</strong>
        <p style={{fontSize:12,color:"#687f8d",lineHeight:1.6}}>Scanne le QR Monniz ou ouvre ton lien de paiement. Règle exactement {validAmount?money(amountXof):"—"} FCFA.</p>
        <img src="/images/monniz-merchant-qr.png" alt="QR code officiel du lien de paiement sécurisé Monniz MerKora GDJ" width="280" height="280" style={{display:"block",width:"min(100%,280px)",height:"auto",margin:"12px auto",borderRadius:12,background:"#fff",padding:8}}/>
        <a href="https://monniz.com/p/paiement-securise-via-merkora-gdj-37f24k" target="_blank" rel="noreferrer" style={{display:"inline-block",padding:"12px 18px",borderRadius:9,background:"#126bfa",color:"#fff",fontWeight:800,fontSize:12,textDecoration:"none"}}>Ouvrir mon paiement sécurisé Monniz ↗</a>
        <div style={{marginTop:12,padding:12,borderRadius:10,background:"#fff",textAlign:"left",fontSize:12,color:"#526b74",lineHeight:1.65}}>Après le paiement, saisis ci-dessous le nom du payeur et la référence reçue. <strong>Le crédit n'est pas instantané :</strong> un administrateur MerKora vérifiera le montant, le nom et la référence. Après validation, ton portefeuille sera crédité. En cas de refus, le motif sera affiché dans le suivi de ta demande.</div>
      </div>}
      {method === "monniz" && <form onSubmit={submitMonnizPayment} style={{display:"grid",gap:12,marginTop:16}}>
        <label style={labelStyle}>Référence exacte de paiement Monniz
          <input required value={reference} onChange={e=>setReference(e.target.value)} maxLength={200} placeholder="Référence affichée après paiement" style={inputStyle}/>
        </label>
        <label style={labelStyle}>Nom du payeur
          <input required value={payerName} onChange={e=>setPayerName(e.target.value)} maxLength={160} placeholder="Nom et prénom utilisés pour payer" style={inputStyle}/>
        </label>
        <button type="submit" disabled={busy||!validAmount} style={{border:0,borderRadius:9,padding:13,background:"#126bfa",color:"#fff",fontWeight:800,cursor:"pointer"}}>{busy?"Envoi de la demande…":"Envoyer pour vérification manuelle"}</button>
      </form>}
      {error && <p role="alert" style={{margin:"12px 0 0",padding:12,borderRadius:9,background:"#fff0ee",color:"#a33a2b",fontSize:12}}>{error}</p>}
      {notice && <p role="status" style={{margin:"12px 0 0",padding:12,borderRadius:9,background:"#eaf6ef",color:"#176b58",fontSize:12}}>{notice}</p>}

      <div style={{marginTop:22,paddingTop:16,borderTop:"1px solid #e5ecef"}}>
        <strong style={{fontSize:13}}>Historique de mes demandes</strong>
        {requests.length===0 ? <p style={{fontSize:11,color:"#71848b"}}>Aucune demande récente.</p> : <div style={{display:"grid",gap:8,marginTop:10}}>
          {requests.map(item=><div key={item.id} style={{display:"flex",justifyContent:"space-between",gap:10,padding:10,borderRadius:9,background:"#f5f7f9",fontSize:11}}>
            <span style={{display:"grid",gap:4}}><span>{new Date(item.created_at).toLocaleString("fr-FR")} · {money(item.amount_xof)} FCFA</span>{item.payment_method==="monniz" && item.external_reference && <span style={{color:"#71848b"}}>Réf. {item.external_reference}</span>}{item.status==="rejected" && item.review_note && <span style={{color:"#a33a2b"}}>Motif : {item.review_note}</span>}</span><strong>{item.status==="pending_review"?"En vérification":item.status==="approved"?"Validée":item.status==="rejected"?"Refusée":item.status}</strong>
          </div>)}
        </div>}
      </div>
    </section>
  );
}
