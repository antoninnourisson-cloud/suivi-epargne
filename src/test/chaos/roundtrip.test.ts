// @vitest-environment jsdom
// Aller-retour des exports et des imports (lot 5.3) : JSON, sauvegarde chiffrée, CSV, anciens formats et fichiers tronqués.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  APP_SCHEMA_VERSION,
  IMPORT_MAX_BYTES,
  IMPORT_TOO_LARGE_MESSAGE,
  canonicalize,
  isFromNewerApp,
  migrate,
  validateImport,
  withoutDeviceOnlyFields,
} from '../../lib/schema';
import {
  CloudBackupError,
  decryptBackup,
  deriveBackupKey,
  encryptBackup,
  formatRecoveryCode,
  parseRecoveryCode,
} from '../../lib/cloudBackupCrypto';
import { b64urlDecode, b64urlEncode } from '../../lib/base64';
import { CSV_BOM, toCsv } from '../../lib/csv';
import { movementsCsvRows } from '../../lib/yearClosing';
import { ZERO, plus, signedCents } from '../../lib/cents';
import { parseISODate } from '../../lib/dates';
import { ignore } from '../../lib/ignore';
import { must } from '../../lib/must';
import { computeIncomeTax, isUnlimited } from '../../lib/finance';
import { getSetAside, setAsideVersion } from '../../services/setAsideVersions';
import { readConfigFile, writeMonthlyBackup } from '../../services/googleDriveService';
import { generateChaos } from './generate';
import { parseCsvCents, parseStrictCsv } from './csvReader';

/** Hasard déterministe à graine (mulberry32) pour tirer les positions de coupure sans Math.random(). */
const seededRng = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** Chaîne d'entrée complète d'un fichier JSON importé (taille en octets UTF-8 + JSON.parse + validateImport). */
const tryReadImport = (
  rawText: string,
): { ok: true; doc: ReturnType<typeof migrate> } | { ok: false; reason: string } => {
  const byteLength = Buffer.byteLength(rawText, 'utf8');
  if (byteLength === 0) return { ok: false, reason: 'Fichier vide.' };
  if (byteLength > IMPORT_MAX_BYTES) return { ok: false, reason: IMPORT_TOO_LARGE_MESSAGE };
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (e) {
    ignore('JSON coupé ou mal formé refusé à l’import')(e);
    return { ok: false, reason: 'JSON illisible.' };
  }
  const errors = validateImport(parsed);
  if (errors.length > 0) return { ok: false, reason: errors.join(' ') };
  return { ok: true, doc: migrate(parsed) };
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

const baseChaosDoc = migrate(generateChaos({ seed: 1 }));

describe('aller-retour JSON et conservation des champs inconnus', () => {
  it('export JSON puis migrate garde le même JSON, tous les soldes/mouvements et les 4 champs inconnus', () => {
    const firstAcc = must(baseChaosDoc.accounts[0], 'premier compte');
    const firstMove = must(firstAcc.movements[0], 'premier mouvement');
    const firstPay = must(baseChaosDoc.pays[0], 'première paie');

    const withUnknowns: Record<string, unknown> = {
      ...withoutDeviceOnlyFields(baseChaosDoc),
      inconnuDocument: { futur: 2029, note: 'à conserver intact' },
      accounts: [
        {
          ...firstAcc,
          inconnuCompte: 'attribut-compte-futur',
          movements: [{ ...firstMove, inconnuMouvement: ['tag-a', 'tag-b'] }, ...firstAcc.movements.slice(1)],
        },
        ...baseChaosDoc.accounts.slice(1),
      ],
      pays: [{ ...firstPay, inconnuPaie: 4242 }, ...baseChaosDoc.pays.slice(1)],
    };

    const exported = JSON.stringify(withUnknowns);
    const outcome = tryReadImport(exported);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;

    const reread: unknown = outcome.doc;
    expect(JSON.stringify(reread)).toBe(exported);
    expect(canonicalize(reread)).toBe(canonicalize(withUnknowns));
    expect(JSON.stringify(migrate(reread))).toBe(exported);
    expect(outcome.doc.accounts).toEqual(withUnknowns.accounts);
    expect(outcome.doc.pays).toEqual(withUnknowns.pays);
    expect(outcome.doc.history).toEqual(baseChaosDoc.history);

    if (!isRecord(reread)) throw new Error('Document attendu');
    expect(reread.inconnuDocument).toEqual({ futur: 2029, note: 'à conserver intact' });
    const rereadAcc: unknown = outcome.doc.accounts[0];
    const rereadMove: unknown = outcome.doc.accounts[0]?.movements[0];
    const rereadPay: unknown = outcome.doc.pays[0];
    expect(isRecord(rereadAcc) && rereadAcc.inconnuCompte).toBe('attribut-compte-futur');
    expect(isRecord(rereadMove) && rereadMove.inconnuMouvement).toEqual(['tag-a', 'tag-b']);
    expect(isRecord(rereadPay) && rereadPay.inconnuPaie).toBe(4242);
  });

  it('withoutDeviceOnlyFields retire geminiApiKey sans toucher au reste', () => {
    const withSecret = migrate({
      ...baseChaosDoc,
      config: { ...baseChaosDoc.config, geminiApiKey: 'cle-locale-secrete', pickerApiKey: 'picker-garde' },
    });
    const clean = withoutDeviceOnlyFields(withSecret);
    expect(clean.config.geminiApiKey).toBeUndefined();
    expect(clean.config.pickerApiKey).toBe('picker-garde');
    const exported = JSON.stringify(clean);
    const reread = migrate(JSON.parse(exported));
    expect(JSON.stringify(reread)).toBe(exported);
    expect(canonicalize(reread)).toBe(canonicalize(clean));
  });
});

describe('aller-retour de la sauvegarde chiffrée (cloudBackupCrypto)', () => {
  const codeBytes = new Uint8Array([10, 21, 32, 43, 54, 65, 76, 87, 98, 109, 120, 131, 142, 153, 164, 175]);
  const wrongBytes = new Uint8Array([10, 21, 32, 43, 54, 65, 76, 87, 98, 109, 120, 131, 142, 153, 164, 176]);
  const salt = new Uint8Array([1, 3, 5, 7, 9, 11, 13, 15, 2, 4, 6, 8, 10, 12, 14, 16]);
  const fixedNow = parseISODate('2026-12-31');

  it.each(['gzip', 'none'] as const)('chiffre puis déchiffre à l’identique (compression : %s)', async zip => {
    const code = formatRecoveryCode(codeBytes);
    const parsedCode = parseRecoveryCode(code);
    expect(parsedCode.ok).toBe(true);
    if (!parsedCode.ok) return;

    const { key, kcv } = await deriveBackupKey(parsedCode.bytes, salt);
    const plaintext = JSON.stringify(withoutDeviceOnlyFields(baseChaosDoc));
    const blob = await encryptBackup(plaintext, key, { salt: b64urlEncode(salt), kcv }, fixedNow, zip);

    const wire: unknown = JSON.parse(JSON.stringify(blob));
    const restoredText = await decryptBackup(wire, parsedCode.bytes);
    expect(restoredText).toBe(plaintext);
    const remigrated = migrate(JSON.parse(restoredText));
    expect(JSON.stringify(remigrated)).toBe(plaintext);
    expect(canonicalize(remigrated)).toBe(canonicalize(baseChaosDoc));
  });

  it('refuse clairement un mauvais code, un contenu coupé ou un octet modifié', async () => {
    const { key, kcv } = await deriveBackupKey(codeBytes, salt);
    const plaintext = JSON.stringify(withoutDeviceOnlyFields(baseChaosDoc));
    const blob = await encryptBackup(plaintext, key, { salt: b64urlEncode(salt), kcv }, fixedNow, 'gzip');

    // 1. Faute de frappe dans le code saisi.
    const code = formatRecoveryCode(codeBytes);
    const typoCode = `${code.slice(0, -1)}${code.endsWith('A') ? 'B' : 'A'}`;
    expect(parseRecoveryCode(typoCode)).toEqual({ ok: false, reason: 'typo' });

    // 2. Mauvais code valide (autre clé).
    await expect(decryptBackup(blob, wrongBytes)).rejects.toThrowError(CloudBackupError);
    await expect(decryptBackup(blob, wrongBytes)).rejects.toMatchObject({ code: 'WRONG_CODE' });

    // 3. Texte chiffré coupé au milieu.
    const truncatedBlob = { ...blob, ct: blob.ct.slice(0, Math.floor(blob.ct.length / 2)) };
    await expect(decryptBackup(truncatedBlob, codeBytes)).rejects.toMatchObject({
      name: 'CloudBackupError',
      code: 'CORRUPTED',
    });

    // 4. Un seul octet changé dans le texte chiffré.
    const ctBytes = b64urlDecode(blob.ct);
    const mid = Math.floor(ctBytes.length / 2);
    ctBytes[mid] = (must(ctBytes[mid], 'octet central') ^ 0x01) & 0xff;
    const bitFlippedBlob = { ...blob, ct: b64urlEncode(ctBytes) };
    await expect(decryptBackup(bitFlippedBlob, codeBytes)).rejects.toMatchObject({
      name: 'CloudBackupError',
      code: 'CORRUPTED',
    });

    // 5. En-tête authentifié modifié (createdAt altéré d'une seconde).
    const tamperedHeader = { ...blob, createdAt: '2026-12-31T23:59:59.000Z' };
    await expect(decryptBackup(tamperedHeader, codeBytes)).rejects.toMatchObject({
      name: 'CloudBackupError',
      code: 'CORRUPTED',
    });
  });
});

describe('copie mensuelle et version mise de côté', () => {
  // Un document moins long : la mise de côté tient dans le stockage de l'appareil simulé.
  const doc = migrate(generateChaos({ seed: 2, movements: 1_000 }));
  const written = () => withoutDeviceOnlyFields(doc);

  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it('copie du mois sur Drive : relue, c’est le même document', async () => {
    localStorage.setItem('google_token', JSON.stringify({ access_token: 'test' }));
    localStorage.setItem('token_expiry', String(Date.now() + 3_600_000));
    const files = new Map<string, string>();
    const reply = (body: string) => new Response(body, { headers: { 'Content-Type': 'application/json' } });
    // Faux Drive : une liste vide, un envoi gardé en mémoire, puis sa relecture.
    vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
      if (init?.method === 'POST' && init.body instanceof FormData) {
        const file = init.body.get('file');
        if (!(file instanceof Blob)) throw new Error('fichier attendu');
        files.set('copie', await file.text());
        return reply('{"id":"copie"}');
      }
      if (input.includes('alt=media')) return reply(must(files.get('copie'), 'copie écrite'));
      return reply('{"files":[]}');
    });
    expect(await writeMonthlyBackup('2026-12', written())).toBe(true);
    const reread = migrate(await readConfigFile('copie'));
    expect(JSON.stringify(reread)).toBe(JSON.stringify(written()));
  });

  it('version mise de côté : relue, c’est le même document', async () => {
    const id = await setAsideVersion({ reason: 'restore', label: 'Avant restauration', fileId: 'f1', data: written() });
    const reread = migrate((await getSetAside(id))?.data);
    expect(JSON.stringify(reread)).toBe(JSON.stringify(written()));
  });
});

describe('aller-retour tableur CSV (toCsv + movementsCsvRows)', () => {
  it('relit guillemets doublés, retours à la ligne, accents, montants exacts et aucune formule exécutable', () => {
    const sampleCsv = toCsv([
      ['Libellé', 'Montant (€)'],
      ['Ligne A\nLigne B\r\n"citée" ; suite', '-12,35'],
      ['=1+1', '0,01'],
    ]);
    expect(sampleCsv.startsWith(CSV_BOM)).toBe(true);
    const sampleRows = parseStrictCsv(sampleCsv);
    expect(sampleRows).toEqual([
      ['Libellé', 'Montant (€)'],
      ['Ligne A\nLigne B\r\n"citée" ; suite', '-12,35'],
      ["'=1+1", '0,01'],
    ]);
    expect(() => parseStrictCsv('"guillemet ouvert')).toThrow(/guillemet/);

    const csvText = toCsv(movementsCsvRows(baseChaosDoc));
    const rows = parseStrictCsv(csvText);
    const expectedMoves = baseChaosDoc.accounts.flatMap(a => a.movements.map(m => ({ acc: a, m })));
    expect(rows).toHaveLength(expectedMoves.length + 1);

    const dangerousStart = /^[=+\-@\t\r]/;
    const plainFrenchAmount = /^-?\d+(?:,\d+)?$/;
    for (const r of rows) {
      for (const cell of r) {
        if (dangerousStart.test(cell)) {
          expect(plainFrenchAmount.test(cell), `cellule dangereuse non échappée : ${cell}`).toBe(true);
        }
      }
    }

    let csvTotal = ZERO;
    const seenLabels = new Set<string>();
    for (const r of rows.slice(1)) {
      const label = must(r[3], 'libellé CSV');
      seenLabels.add(label);
      csvTotal = plus(csvTotal, parseCsvCents(must(r[5], 'montant CSV')));
    }
    const docTotal = expectedMoves.reduce((sum, { m }) => plus(sum, signedCents(m)), ZERO);
    expect(csvTotal).toBe(docTotal);

    expect(seenLabels.has('Épargne été : àéèùçœ ÂÊÎÔÛ')).toBe(true);
    expect(seenLabels.has('🎉 Cadeau d’anniversaire 🎂💶')).toBe(true);
    expect(seenLabels.has('تحويل إلى حساب التوفير')).toBe(true);
    expect(seenLabels.has('Virement « vacances » "été" \'2024\'')).toBe(true);
    expect(seenLabels.has('Ligne 1\nLigne 2\r\nLigne 3')).toBe(true);
    expect(seenLabels.has("'=SOMME(A1:A9)")).toBe(true);
    expect(seenLabels.has("'+33 6 00 00 00 00")).toBe(true);
    expect(seenLabels.has("'-100 € remboursement")).toBe(true);
    expect(seenLabels.has("'@cmd|/C calc")).toBe(true);
  });
});

describe('fichiers d’exemple de chaque époque (src/lib/__fixtures__)', () => {
  const fixturesDir = 'src/lib/__fixtures__';
  const rawFiles = readdirSync(fixturesDir)
    .filter(f => f.endsWith('.json') && !f.endsWith('.migrated.json'))
    .sort();

  it('trouve les quatre époques connues', () => {
    expect(rawFiles.length).toBeGreaterThanOrEqual(4);
  });

  it.each(rawFiles)('%s : migré, exporté puis relu à l’identique', fileName => {
    const raw: unknown = JSON.parse(readFileSync(join(fixturesDir, fileName), 'utf8'));
    const migrated = migrate(raw);
    const snapshotPath = join(fixturesDir, fileName.replace(/\.json$/, '.migrated.json'));
    const expectedSnapshotText = readFileSync(snapshotPath, 'utf8').replace(/\r\n/g, '\n');
    expect(`${JSON.stringify(migrated, null, 2)}\n`).toBe(expectedSnapshotText);

    const exported = JSON.stringify(withoutDeviceOnlyFields(migrated));
    const reimported = tryReadImport(exported);
    expect(reimported.ok).toBe(true);
    if (!reimported.ok) return;

    expect(JSON.stringify(reimported.doc)).toBe(exported);
    expect(canonicalize(reimported.doc)).toBe(canonicalize(migrated));
    expect(reimported.doc.accounts).toEqual(migrated.accounts);
    expect(reimported.doc.pays).toEqual(migrated.pays);
    expect(reimported.doc.history).toEqual(migrated.history);
  });
});

describe('refus des fichiers JSON coupés, vides, trop gros ou d’une version future', () => {
  it('refuse le JSON complet coupé à dix positions tirées avec une graine', () => {
    const full = JSON.stringify(withoutDeviceOnlyFields(baseChaosDoc));
    const rng = seededRng(20260503);
    const positions = new Set<number>();
    while (positions.size < 10) {
      positions.add(1 + Math.floor(rng() * (full.length - 1)));
    }
    expect(positions.size).toBe(10);
    for (const pos of positions) {
      const cut = full.slice(0, pos);
      const res = tryReadImport(cut);
      expect(res.ok, `coupure à l’indice ${pos} sur ${full.length}`).toBe(false);
    }
  });

  it('refuse 0 octet et 10 Mo + 1 octet, accepte exactement 10 Mo', () => {
    expect(tryReadImport('').ok).toBe(false);

    const shell = JSON.stringify({
      schemaVersion: APP_SCHEMA_VERSION,
      accounts: [],
      remplissage: '',
    });
    const padLen = IMPORT_MAX_BYTES - Buffer.byteLength(shell, 'utf8');
    const exact10Mb = shell.replace('"remplissage":""', `"remplissage":"${'x'.repeat(padLen)}"`);
    expect(Buffer.byteLength(exact10Mb, 'utf8')).toBe(IMPORT_MAX_BYTES);
    expect(tryReadImport(exact10Mb).ok).toBe(true);

    const over10Mb = shell.replace('"remplissage":""', `"remplissage":"${'x'.repeat(padLen + 1)}"`);
    expect(Buffer.byteLength(over10Mb, 'utf8')).toBe(IMPORT_MAX_BYTES + 1);
    const rejected = tryReadImport(over10Mb);
    expect(rejected).toEqual({ ok: false, reason: IMPORT_TOO_LARGE_MESSAGE });
  });

  it('refuse une version future, un autre type ou un compte corrompu', () => {
    const future = { ...withoutDeviceOnlyFields(baseChaosDoc), schemaVersion: APP_SCHEMA_VERSION + 1 };
    expect(isFromNewerApp(future)).toBe(true);
    expect(tryReadImport(JSON.stringify(future)).ok).toBe(false);

    for (const invalid of [
      'null',
      '[]',
      '"texte"',
      '123',
      '{}',
      '{"accounts":[{"id":"a","name":"A","ownedAmount":"x"}]}',
    ]) {
      expect(tryReadImport(invalid).ok, invalid).toBe(false);
    }
  });
});

describe('écarts trouvés par l’aller-retour', () => {
  it('dernière tranche d’impôt : « sans limite » s’écrit null dans le fichier, et donne le même impôt', () => {
    const before = withoutDeviceOnlyFields(migrate({ accounts: [] }));
    const after = migrate(JSON.parse(JSON.stringify(before)));
    expect(JSON.stringify(after)).toBe(JSON.stringify(before));
    const brackets = (d: ReturnType<typeof migrate>) => must(d.fiscalConfig, 'paramètres fiscaux').taxBrackets;
    expect(isUnlimited(brackets(before).at(-1)?.limit)).toBe(true);
    expect(isUnlimited(brackets(after).at(-1)?.limit)).toBe(true);
    for (const income of [0, 11_600, 45_000, 1_000_000])
      expect(computeIncomeTax(income, brackets(after))).toBe(computeIncomeTax(income, brackets(before)));
  });

  it('fichier de janvier 2026, montant écrit en texte (« 812.5 ») : accepté à l’import comme au chargement', () => {
    const raw: unknown = JSON.parse(readFileSync('src/lib/__fixtures__/fichier-2026-01.json', 'utf8'));
    expect(validateImport(raw)).toEqual([]);
  });
});
