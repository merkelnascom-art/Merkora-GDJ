export type WalletEntryKind =
  | "credit"
  | "spend"
  | "reserve"
  | "release"
  | "spend_reserved"
  | "restore"
  | "transfer_out"
  | "transfer_in";

export interface WalletLedgerEntry {
  id: string;
  operationId: string;
  accountId: string;
  kind: WalletEntryKind;
  /** Integer half-GDJ units: 1 unit represents exactly 0.5 GDJ. */
  amountHalfGdj: number;
  createdAt: string;
  reservationId?: string;
  transferAmountHalfGdj?: number;
  feeHalfGdj?: number;
  reversesEntryId?: string;
}

export interface WalletBalance {
  availableGdj: number;
  reservedGdj: number;
  spentGdj: number;
  creditedGdj: number;
  receivedGdj: number;
  transferredOutGdj: number;
  transferFeesGdj: number;
}

const HALF_UNITS_PER_GDJ = 2;
const HALF_UNIT_TOLERANCE = 1e-9;

function assertHalfUnitAmount(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${label} doit être un entier positif en demi-GDJ.`);
  }
}

function assertIntegerTransferAmount(amountGdj: number): void {
  if (!Number.isSafeInteger(amountGdj)) {
    throw new Error("Les transferts doivent être exprimés en GDJ entiers.");
  }
  if (amountGdj < 10) {
    throw new Error("Le transfert minimum est de 10 GDJ.");
  }
}

function assertNonEmpty(value: string, label: string): void {
  if (!value.trim()) throw new Error(`${label} est obligatoire.`);
}

/** Converts GDJ to exact half-GDJ integer units so 1.5 GDJ never uses float storage. */
export function gdjToHalfUnits(amountGdj: number): number {
  if (!Number.isFinite(amountGdj) || amountGdj < 0) {
    throw new Error("Montant GDJ invalide.");
  }
  const halfUnits = Math.round(amountGdj * HALF_UNITS_PER_GDJ);
  if (!Number.isSafeInteger(halfUnits) || Math.abs(amountGdj * HALF_UNITS_PER_GDJ - halfUnits) > HALF_UNIT_TOLERANCE) {
    throw new Error("Un montant GDJ doit être un multiple de 0,5.");
  }
  return halfUnits;
}

/** Converts exact half-GDJ integer units back to the display amount. */
export function halfUnitsToGdj(amountHalfGdj: number): number {
  if (!Number.isSafeInteger(amountHalfGdj) || amountHalfGdj < 0) {
    throw new Error("Le montant en demi-GDJ doit être un entier positif ou nul.");
  }
  return amountHalfGdj / HALF_UNITS_PER_GDJ;
}

/** 1.5 GDJ is charged for every completed 10-GDJ tranche. */
export function calculateTransferFeeGdj(amountGdj: number): number {
  assertIntegerTransferAmount(amountGdj);
  return Math.floor(amountGdj / 10) * 1.5;
}

/**
 * Rebuilds one wallet balance from its append-only ledger.
 * Entries must be supplied in ledger order. A malformed or duplicated sequence
 * is rejected rather than silently producing a negative or inconsistent balance.
 */
export function calculateWalletBalance(
  entries: readonly WalletLedgerEntry[],
  accountId: string,
): WalletBalance {
  assertNonEmpty(accountId, "Le compte GDJ");

  let available = 0;
  let reserved = 0;
  let spent = 0;
  let credited = 0;
  let received = 0;
  let transferredOut = 0;
  let transferFees = 0;

  const entryIds = new Set<string>();
  const operationIds = new Set<string>();
  const reservations = new Map<string, number>();
  const reversibleSpends = new Map<string, number>();

  for (const entry of entries) {
    if (entry.accountId !== accountId) continue;

    assertNonEmpty(entry.id, "L'identifiant de l'écriture");
    assertNonEmpty(entry.operationId, "L'identifiant de l'opération");
    if (!Number.isFinite(Date.parse(entry.createdAt))) {
      throw new Error("Date d'écriture GDJ invalide.");
    }
    if (entryIds.has(entry.id) || operationIds.has(entry.operationId)) {
      throw new Error("Écriture GDJ ou opération dupliquée.");
    }
    entryIds.add(entry.id);
    operationIds.add(entry.operationId);
    assertHalfUnitAmount(entry.amountHalfGdj, "Le montant");

    switch (entry.kind) {
      case "credit": {
        available += entry.amountHalfGdj;
        credited += entry.amountHalfGdj;
        break;
      }
      case "spend": {
        if (available < entry.amountHalfGdj) {
          throw new Error("Le registre produirait un solde GDJ négatif.");
        }
        available -= entry.amountHalfGdj;
        spent += entry.amountHalfGdj;
        reversibleSpends.set(entry.id, entry.amountHalfGdj);
        break;
      }
      case "reserve": {
        assertNonEmpty(entry.reservationId ?? "", "La réservation GDJ");
        if (available < entry.amountHalfGdj) {
          throw new Error("Le registre produirait un solde GDJ négatif.");
        }
        available -= entry.amountHalfGdj;
        reserved += entry.amountHalfGdj;
        reservations.set(entry.reservationId!, (reservations.get(entry.reservationId!) ?? 0) + entry.amountHalfGdj);
        break;
      }
      case "release": {
        assertNonEmpty(entry.reservationId ?? "", "La réservation GDJ");
        const held = reservations.get(entry.reservationId!) ?? 0;
        if (held < entry.amountHalfGdj) {
          throw new Error("Libération supérieure au montant réservé.");
        }
        reservations.set(entry.reservationId!, held - entry.amountHalfGdj);
        reserved -= entry.amountHalfGdj;
        available += entry.amountHalfGdj;
        break;
      }
      case "spend_reserved": {
        assertNonEmpty(entry.reservationId ?? "", "La réservation GDJ");
        const held = reservations.get(entry.reservationId!) ?? 0;
        if (held < entry.amountHalfGdj) {
          throw new Error("Débit supérieur au montant réservé.");
        }
        reservations.set(entry.reservationId!, held - entry.amountHalfGdj);
        reserved -= entry.amountHalfGdj;
        spent += entry.amountHalfGdj;
        reversibleSpends.set(entry.id, entry.amountHalfGdj);
        break;
      }
      case "restore": {
        assertNonEmpty(entry.reversesEntryId ?? "", "L'écriture à restaurer");
        const remaining = reversibleSpends.get(entry.reversesEntryId!);
        if (remaining === undefined || remaining < entry.amountHalfGdj || spent < entry.amountHalfGdj) {
          throw new Error("Restauration supérieure au montant dépensé ou référence inconnue.");
        }
        reversibleSpends.set(entry.reversesEntryId!, remaining - entry.amountHalfGdj);
        spent -= entry.amountHalfGdj;
        available += entry.amountHalfGdj;
        break;
      }
      case "transfer_out": {
        const transferAmount = entry.transferAmountHalfGdj;
        const fee = entry.feeHalfGdj;
        if (transferAmount === undefined || fee === undefined) {
          throw new Error("Le transfert sortant doit détailler le montant et les frais.");
        }
        if (!Number.isSafeInteger(transferAmount) || transferAmount <= 0 || !Number.isSafeInteger(fee) || fee < 0) {
          throw new Error("Détail de transfert GDJ invalide.");
        }
        if (!Number.isSafeInteger(transferAmount + fee) || transferAmount + fee !== entry.amountHalfGdj) {
          throw new Error("Le débit du transfert doit égaler le montant envoyé plus les frais.");
        }
        const sentAmountGdj = halfUnitsToGdj(transferAmount);
        const expectedFeeHalfGdj = gdjToHalfUnits(calculateTransferFeeGdj(sentAmountGdj));
        if (fee !== expectedFeeHalfGdj) {
          throw new Error("Les frais du transfert ne respectent pas la règle GDJ.");
        }
        if (available < entry.amountHalfGdj) {
          throw new Error("Le registre produirait un solde GDJ négatif.");
        }
        available -= entry.amountHalfGdj;
        transferredOut += transferAmount;
        transferFees += fee;
        break;
      }
      case "transfer_in": {
        if (entry.amountHalfGdj % HALF_UNITS_PER_GDJ !== 0) {
          throw new Error("Un transfert reçu doit être exprimé en GDJ entiers.");
        }
        available += entry.amountHalfGdj;
        received += entry.amountHalfGdj;
        break;
      }
      default: {
        const exhaustive: never = entry.kind;
        throw new Error(`Type d'écriture GDJ inconnu : ${String(exhaustive)}`);
      }
    }

    if (available < 0 || reserved < 0 || spent < 0) {
      throw new Error("Le registre produirait un solde GDJ négatif.");
    }
  }

  return {
    availableGdj: halfUnitsToGdj(available),
    reservedGdj: halfUnitsToGdj(reserved),
    spentGdj: halfUnitsToGdj(spent),
    creditedGdj: halfUnitsToGdj(credited),
    receivedGdj: halfUnitsToGdj(received),
    transferredOutGdj: halfUnitsToGdj(transferredOut),
    transferFeesGdj: halfUnitsToGdj(transferFees),
  };
}

/** Builds the two append-only entries for one atomic transfer operation. */
export function createTransferEntries(
  entries: readonly WalletLedgerEntry[],
  input: {
    operationId: string;
    senderAccountId: string;
    recipientAccountId: string;
    amountGdj: number;
    createdAt: string;
  },
): WalletLedgerEntry[] {
  assertNonEmpty(input.operationId, "L'identifiant de transfert");
  assertNonEmpty(input.senderAccountId, "Le compte expéditeur");
  assertNonEmpty(input.recipientAccountId, "Le compte destinataire");
  if (!Number.isFinite(Date.parse(input.createdAt))) {
    throw new Error("Date d'écriture GDJ invalide.");
  }
  if (input.senderAccountId === input.recipientAccountId) {
    throw new Error("Un transfert GDJ vers soi-même est interdit.");
  }
  if (entries.some((entry) => entry.operationId === input.operationId)) {
    throw new Error("Cette opération GDJ existe déjà.");
  }
  const generatedEntryIds = new Set([`${input.operationId}:sender`, `${input.operationId}:recipient`]);
  if (entries.some((entry) => generatedEntryIds.has(entry.id))) {
    throw new Error("Identifiant d'écriture GDJ déjà utilisé.");
  }

  const feeGdj = calculateTransferFeeGdj(input.amountGdj);
  const amountHalfGdj = gdjToHalfUnits(input.amountGdj);
  const feeHalfGdj = gdjToHalfUnits(feeGdj);
  const totalDebitHalfGdj = amountHalfGdj + feeHalfGdj;
  const senderBalance = calculateWalletBalance(entries, input.senderAccountId);
  const availableHalfGdj = gdjToHalfUnits(senderBalance.availableGdj);

  if (availableHalfGdj < totalDebitHalfGdj) {
    throw new Error("Solde GDJ insuffisant pour le montant et les frais.");
  }

  return [
    {
      id: `${input.operationId}:sender`,
      operationId: input.operationId,
      accountId: input.senderAccountId,
      kind: "transfer_out",
      amountHalfGdj: totalDebitHalfGdj,
      transferAmountHalfGdj: amountHalfGdj,
      feeHalfGdj,
      createdAt: input.createdAt,
    },
    {
      id: `${input.operationId}:recipient`,
      operationId: input.operationId,
      accountId: input.recipientAccountId,
      kind: "transfer_in",
      amountHalfGdj,
      createdAt: input.createdAt,
    },
  ];
}
