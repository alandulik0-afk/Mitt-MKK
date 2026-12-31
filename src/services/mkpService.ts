import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { CASH_DENOMINATIONS, type MkpAccount, type MkpCard, type MkpTransaction } from '../types';

export function randomDigits(length: number): string {
  const arr = new Uint8Array(length);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => (b % 10).toString()).join('');
}

export function makeAccountNumber(prefix = 'MKK'): string {
  return `${prefix}-${randomDigits(4)}-${randomDigits(4)}`;
}

export function makeId(prefix: string): string {
  const rand = Array.from(crypto.getRandomValues(new Uint8Array(6)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export async function signReceiptOnServer(input: {
  reference: string;
  amount: number;
  channel: string;
  fromAccountId: string;
  toAccountId: string;
}): Promise<string> {
  try {
    const res = await fetch('/api/mkk/receipts/sign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!res.ok) return `local_${randomDigits(12)}`;
    const data = (await res.json()) as { receiptHash?: string };
    return data.receiptHash || `local_${randomDigits(12)}`;
  } catch {
    return `local_${randomDigits(12)}`;
  }
}

export async function pushNotification(
  ownerId: string,
  category: 'chat' | 'mkp' | 'alert' | 'business' | 'store' | 'calendar' | 'system',
  title: string,
  body: string,
): Promise<void> {
  const notifId = makeId('ntf');
  try {
    await setDoc(doc(db, 'notifications', notifId), {
      ownerId,
      category,
      title: title.slice(0, 100),
      body: body.slice(0, 300),
      read: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `notifications/${notifId}`);
  }
}

export async function createMkpAccount(params: {
  ownerId: string;
  accountName: string;
  accountType: 'personal' | 'savings' | 'business' | 'cash';
  businessId?: string;
  initialBalance?: number;
}): Promise<string> {
  const id = makeId('acc');
  const balance = Math.max(0, Math.round((params.initialBalance ?? 0) * 100) / 100);
  const payload: Record<string, unknown> = {
    ownerId: params.ownerId,
    businessId: params.businessId ?? '',
    accountNumber: makeAccountNumber(params.accountType === 'business' ? 'FGT' : params.accountType === 'cash' ? 'KNT' : 'MKP'),
    accountName: params.accountName.trim().slice(0, 64),
    accountType: params.accountType,
    currency: 'MKP',
    balance,
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (params.accountType === 'cash') {
    for (const d of CASH_DENOMINATIONS) {
      payload[d.key] = 0;
    }
  }

  try {
    await setDoc(doc(db, 'accounts', id), payload);
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `accounts/${id}`);
  }
}

export async function issueMkpCard(params: {
  ownerId: string;
  accountId: string;
  cardLabel: string;
  cardType: 'digital' | 'physical_nfc' | 'business';
  chipDesign: 'midnight' | 'sapphire' | 'obsidian';
  dailyLimit: number;
}): Promise<string> {
  const id = makeId('crd');
  const last4 = randomDigits(4);
  const token = `tok_${randomDigits(12)}_${id.slice(-6)}`;
  const now = new Date();
  const expMonth = String(now.getMonth() + 1).padStart(2, '0');
  const expYear = String((now.getFullYear() + 4) % 100).padStart(2, '0');

  try {
    await setDoc(doc(db, 'cards', id), {
      ownerId: params.ownerId,
      accountId: params.accountId,
      cardLabel: params.cardLabel.trim().slice(0, 64),
      cardType: params.cardType,
      last4,
      maskedNumber: `5390 •••• •••• ${last4}`,
      nfcTokenId: token,
      chipDesign: params.chipDesign,
      expiry: `${expMonth}/${expYear}`,
      contactlessEnabled: true,
      dailyLimit: Math.max(0, Math.min(500000, params.dailyLimit)),
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `cards/${id}`);
  }
}

export async function updateCardSettings(
  cardId: string,
  updates: Partial<Pick<MkpCard, 'status' | 'contactlessEnabled' | 'dailyLimit' | 'cardLabel' | 'chipDesign'>>,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'cards', cardId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `cards/${cardId}`);
  }
}

export async function executeAtomicTransfer(params: {
  actorUid: string;
  fromAccountId?: string;
  toAccountId?: string;
  amount: number;
  channel: MkpTransaction['channel'];
  fromLabel: string;
  toLabel: string;
  note?: string;
  idempotencyKey?: string;
  receiptHash?: string;
  cashDelta?: Record<string, number>;
}): Promise<{ txId: string; reference: string; receiptHash: string }> {
  const amount = Math.round(params.amount * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Beloppet måste vara större än 0 MKP.');
  }

  const idempotencyKey = params.idempotencyKey || makeId('idem');
  const txId = makeId('tx');
  const reference = `MKP-${randomDigits(6)}`;
  const receiptHash =
    params.receiptHash ||
    (await signReceiptOnServer({
      reference,
      amount,
      channel: params.channel,
      fromAccountId: params.fromAccountId ?? '',
      toAccountId: params.toAccountId ?? '',
    }));

  try {
    await runTransaction(db, async (transaction) => {
      const idemRef = doc(db, 'idempotencyKeys', idempotencyKey);
      const idemSnap = await transaction.get(idemRef);
      if (idemSnap.exists()) {
        throw new Error('Denna betalning har redan genomförts (skydd mot dubbelbetalning).');
      }

      let fromOwnerId = params.actorUid;
      let toOwnerId = params.actorUid;

      let fromSnapData: MkpAccount | null = null;
      let toSnapData: MkpAccount | null = null;

      if (params.fromAccountId) {
        const fromRef = doc(db, 'accounts', params.fromAccountId);
        const fromSnap = await transaction.get(fromRef);
        if (!fromSnap.exists()) {
          throw new Error('Avsändarkontot hittades inte.');
        }
        fromSnapData = { id: fromSnap.id, ...(fromSnap.data() as Omit<MkpAccount, 'id'>) };
        if (fromSnapData.status !== 'active') {
          throw new Error('Avsändarkontot är spärrat eller stängt.');
        }
        if (fromSnapData.balance < amount) {
          throw new Error('Otillräckligt MKP-saldo på kontot.');
        }
        fromOwnerId = fromSnapData.ownerId;
      }

      if (params.toAccountId) {
        const toRef = doc(db, 'accounts', params.toAccountId);
        const toSnap = await transaction.get(toRef);
        if (!toSnap.exists()) {
          throw new Error('Mottagarkontot hittades inte.');
        }
        toSnapData = { id: toSnap.id, ...(toSnap.data() as Omit<MkpAccount, 'id'>) };
        if (toSnapData.status !== 'active') {
          throw new Error('Mottagarkontot är spärrat eller stängt.');
        }
        toOwnerId = toSnapData.ownerId;
      }

      if (params.fromAccountId && fromSnapData) {
        const nextBalance = Math.round((fromSnapData.balance - amount) * 100) / 100;
        const patch: Record<string, unknown> = {
          balance: nextBalance,
          updatedAt: serverTimestamp(),
        };
        if (fromSnapData.accountType === 'cash' && params.cashDelta) {
          for (const d of CASH_DENOMINATIONS) {
            const delta = params.cashDelta[d.key] ?? 0;
            const current = Number((fromSnapData as unknown as Record<string, number>)[d.key] ?? 0);
            patch[d.key] = Math.max(0, current + delta);
          }
        }
        transaction.update(doc(db, 'accounts', params.fromAccountId), patch);
      }

      if (params.toAccountId && toSnapData) {
        const nextBalance = Math.round((toSnapData.balance + amount) * 100) / 100;
        const patch: Record<string, unknown> = {
          balance: nextBalance,
          updatedAt: serverTimestamp(),
        };
        if (toSnapData.accountType === 'cash' && params.cashDelta) {
          for (const d of CASH_DENOMINATIONS) {
            const delta = params.cashDelta[d.key] ?? 0;
            const current = Number((toSnapData as unknown as Record<string, number>)[d.key] ?? 0);
            patch[d.key] = Math.max(0, current + delta);
          }
        }
        transaction.update(doc(db, 'accounts', params.toAccountId), patch);
      }

      transaction.set(idemRef, {
        ownerId: params.actorUid,
        txId,
        createdAt: serverTimestamp(),
      });

      transaction.set(doc(db, 'transactions', txId), {
        fromAccountId: params.fromAccountId ?? '',
        toAccountId: params.toAccountId ?? '',
        fromOwnerId,
        toOwnerId,
        fromLabel: params.fromLabel.slice(0, 80),
        toLabel: params.toLabel.slice(0, 80),
        amount,
        channel: params.channel,
        reference,
        note: (params.note ?? '').slice(0, 200),
        receiptHash: receiptHash.slice(0, 96),
        idempotencyKey,
        status: 'completed',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    await pushNotification(
      params.actorUid,
      'mkp',
      `MKP ${params.channel.toUpperCase()}`,
      `${amount.toLocaleString('sv-SE')} MKP · ${params.toLabel} (${reference})`,
    );

    return { txId, reference, receiptHash };
  } catch (err) {
    if (err instanceof Error && (err.message.includes('Otillräckligt') || err.message.includes('dubbelbetalning') || err.message.includes('hittades inte') || err.message.includes('spärrat'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, 'transactions');
  }
}

export async function findPrimaryAccountByOwner(ownerId: string): Promise<MkpAccount | null> {
  try {
    const q = query(
      collection(db, 'accounts'),
      where('ownerId', '==', ownerId),
      where('accountType', '==', 'personal'),
      limit(1),
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const d = snap.docs[0];
    return { id: d.id, ...(d.data() as Omit<MkpAccount, 'id'>) };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'accounts');
  }
}
