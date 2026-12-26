import zlib from 'node:zlib';
import {
  ARABIC_LETTERS,
  LETTERS_CATEGORIES,
  normalizeArabicLetter,
  normalizeArabicText,
  type LettersDifficulty,
  type LettersQuestion,
} from './lettersBank/types.ts';

const VALID_LETTERS = new Set<string>(ARABIC_LETTERS);
const VALID_CATEGORIES = new Set<string>(LETTERS_CATEGORIES);
const VALID_DIFFICULTIES = new Set<string>(['easy', 'medium', 'hard']);

export interface ParsedLettersRow {
  letter: string;
  category: string;
  difficulty: LettersDifficulty;
  questionAr: string;
  answerAr: string;
  altAnswers: string[];
  explanationAr: string;
  isActive: boolean;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function unescapeXml(value: string): string {
  return value
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');
}

function csvEscape(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function exportLettersToCsv(
  rows: Array<{ id?: string; payload: LettersQuestion; isActive: boolean }>
): string {
  const headers = [
    'letter',
    'category',
    'difficulty',
    'questionAr',
    'answerAr',
    'altAnswers',
    'explanationAr',
    'isActive',
  ];
  const lines = [headers.join(',')];
  for (const row of rows) {
    const p = row.payload;
    lines.push(
      [
        csvEscape(p.letter || ''),
        csvEscape(p.category || ''),
        csvEscape(p.difficulty || 'medium'),
        csvEscape(p.questionAr || ''),
        csvEscape(p.answerAr || ''),
        csvEscape(Array.isArray(p.altAnswers) ? p.altAnswers.join(' | ') : ''),
        csvEscape(p.explanationAr || ''),
        row.isActive ? '1' : '0',
      ].join(',')
    );
  }
  return '\uFEFF' + lines.join('\r\n');
}

export function parseCsvRecords(csvText: string): string[][] {
  const clean = csvText.replace(/^\uFEFF/, '');
  const records: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i++;
      row.push(field);
      records.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      records.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    records.push(row);
  }
  return records.filter((r) => r.some((cell) => cell.trim().length > 0));
}

// ---------------------------------------------------------------------------
// Minimal CRC32 + OOXML (.xlsx) ZIP Writer & Reader (Zero external deps)
// ---------------------------------------------------------------------------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZip(entries: Array<{ name: string; data: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const compressed = zlib.deflateRawSync(entry.data);
    const crc = crc32(entry.data);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8
    localHeader.writeUInt16LE(8, 8); // Deflate
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(entry.data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(entry.data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralSize = centralParts.reduce((s, b) => s + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

function colIndexToLetter(idx: number): string {
  let n = idx + 1;
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function colLettersToIndex(letters: string): number {
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return idx - 1;
}

export function exportLettersToXlsx(
  rows: Array<{ id?: string; payload: LettersQuestion; isActive: boolean }>
): Buffer {
  const sheetRows: string[][] = [
    ['letter', 'category', 'difficulty', 'questionAr', 'answerAr', 'altAnswers', 'explanationAr', 'isActive'],
    ...rows.map((r) => [
      r.payload.letter || '',
      r.payload.category || '',
      r.payload.difficulty || 'medium',
      r.payload.questionAr || '',
      r.payload.answerAr || '',
      Array.isArray(r.payload.altAnswers) ? r.payload.altAnswers.join(' | ') : '',
      r.payload.explanationAr || '',
      r.isActive ? '1' : '0',
    ]),
  ];

  const rowsXml = sheetRows
    .map((cells, rIdx) => {
      const rowNum = rIdx + 1;
      const cellsXml = cells
        .map((val, cIdx) => {
          const ref = `${colIndexToLetter(cIdx)}${rowNum}`;
          return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(val)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rowNum}">${cellsXml}</row>`;
    })
    .join('');

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0" rightToLeft="1"/></sheetViews><sheetData>${rowsXml}</sheetData></worksheet>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="ZAMO Letters" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="1"><font><sz val="11"/><name val="Arial"/></font></fonts>
  <fills count="1"><fill><patternFill patternType="none"/></fill></fills>
  <borders count="1"><border/></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs>
</styleSheet>`;

  return buildZip([
    { name: '[Content_Types].xml', data: Buffer.from(contentTypesXml, 'utf8') },
    { name: '_rels/.rels', data: Buffer.from(rootRelsXml, 'utf8') },
    { name: 'xl/workbook.xml', data: Buffer.from(workbookXml, 'utf8') },
    { name: 'xl/_rels/workbook.xml.rels', data: Buffer.from(workbookRelsXml, 'utf8') },
    { name: 'xl/styles.xml', data: Buffer.from(stylesXml, 'utf8') },
    { name: 'xl/worksheets/sheet1.xml', data: Buffer.from(sheetXml, 'utf8') },
  ]);
}

function readZipEntries(buffer: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>();
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('INVALID_XLSX_ARCHIVE');
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  let ptr = buffer.readUInt32LE(eocdOffset + 16);

  for (let i = 0; i < totalEntries && ptr + 46 <= buffer.length; i++) {
    if (buffer.readUInt32LE(ptr) !== 0x02014b50) break;
    const method = buffer.readUInt16LE(ptr + 10);
    const compressedSize = buffer.readUInt32LE(ptr + 20);
    const nameLen = buffer.readUInt16LE(ptr + 28);
    const extraLen = buffer.readUInt16LE(ptr + 30);
    const commentLen = buffer.readUInt16LE(ptr + 32);
    const localOffset = buffer.readUInt32LE(ptr + 42);
    const name = buffer.subarray(ptr + 46, ptr + 46 + nameLen).toString('utf8');

    if (localOffset + 30 <= buffer.length && buffer.readUInt32LE(localOffset) === 0x04034b50) {
      const lNameLen = buffer.readUInt16LE(localOffset + 26);
      const lExtraLen = buffer.readUInt16LE(localOffset + 28);
      const dataStart = localOffset + 30 + lNameLen + lExtraLen;
      const slice = buffer.subarray(dataStart, dataStart + compressedSize);
      if (method === 0) {
        entries.set(name, Buffer.from(slice));
      } else if (method === 8) {
        entries.set(name, zlib.inflateRawSync(slice));
      }
    }

    ptr += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

export function parseXlsxRecords(buffer: Buffer): string[][] {
  const entries = readZipEntries(buffer);
  const sharedStrings: string[] = [];
  const ssBuf = entries.get('xl/sharedStrings.xml');
  if (ssBuf) {
    const ssXml = ssBuf.toString('utf8');
    const siMatches = ssXml.match(/<si\b[^>]*>[\s\S]*?<\/si>/g) || [];
    for (const si of siMatches) {
      const tMatches = si.match(/<t\b[^>]*>([\s\S]*?)<\/t>/g) || [];
      const joined = tMatches
        .map((t) => unescapeXml(t.replace(/^<t\b[^>]*>/, '').replace(/<\/t>$/, '')))
        .join('');
      sharedStrings.push(joined);
    }
  }

  let sheetBuf = entries.get('xl/worksheets/sheet1.xml');
  if (!sheetBuf) {
    for (const [k, v] of entries.entries()) {
      if (k.startsWith('xl/worksheets/sheet') && k.endsWith('.xml')) {
        sheetBuf = v;
        break;
      }
    }
  }
  if (!sheetBuf) {
    throw new Error('NO_WORKSHEET_FOUND');
  }

  const xml = sheetBuf.toString('utf8');
  const rows: string[][] = [];
  const rowMatches = xml.match(/<row\b[^>]*>[\s\S]*?<\/row>/g) || [];

  for (const rXml of rowMatches) {
    const cells: string[] = [];
    const cellRegex = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
    let m: RegExpExecArray | null;
    while ((m = cellRegex.exec(rXml)) !== null) {
      const attrs = m[1] || '';
      const inner = m[2] || '';
      const refMatch = attrs.match(/\br="([A-Z]+)\d+"/i);
      const typeMatch = attrs.match(/\bt="([^"]+)"/i);
      const colIdx = refMatch ? colLettersToIndex(refMatch[1].toUpperCase()) : cells.length;
      const cellType = typeMatch ? typeMatch[1] : '';

      let val = '';
      if (cellType === 'inlineStr') {
        const tParts = inner.match(/<t\b[^>]*>([\s\S]*?)<\/t>/g) || [];
        val = tParts
          .map((t) => unescapeXml(t.replace(/^<t\b[^>]*>/, '').replace(/<\/t>$/, '')))
          .join('');
      } else {
        const vMatch = inner.match(/<v\b[^>]*>([\s\S]*?)<\/v>/);
        const rawV = vMatch ? unescapeXml(vMatch[1]) : '';
        if (cellType === 's') {
          const sIdx = Number(rawV);
          val = Number.isInteger(sIdx) && sharedStrings[sIdx] !== undefined ? sharedStrings[sIdx] : '';
        } else {
          val = rawV;
        }
      }
      while (cells.length <= colIdx) cells.push('');
      cells[colIdx] = val;
    }
    if (cells.some((c) => c.trim().length > 0)) {
      rows.push(cells);
    }
  }
  return rows;
}

export function normalizeParsedLettersRecords(records: string[][]): {
  valid: ParsedLettersRow[];
  errors: Array<{ row: number; reason: string }>;
} {
  if (records.length === 0) return { valid: [], errors: [{ row: 1, reason: 'EMPTY_FILE' }] };

  const headerMap = new Map<string, number>();
  const firstRow = records[0].map((h) => h.trim().toLowerCase());
  const aliases: Record<string, string> = {
    letter: 'letter',
    الحرف: 'letter',
    category: 'category',
    الفئة: 'category',
    difficulty: 'difficulty',
    الصعوبة: 'difficulty',
    questionar: 'questionAr',
    question: 'questionAr',
    السؤال: 'questionAr',
    answerar: 'answerAr',
    answer: 'answerAr',
    الإجابة: 'answerAr',
    الاجابة: 'answerAr',
    altanswers: 'altAnswers',
    بدائل: 'altAnswers',
    explanationar: 'explanationAr',
    explanation: 'explanationAr',
    الشرح: 'explanationAr',
    isactive: 'isActive',
    الحالة: 'isActive',
  };

  let hasHeader = false;
  firstRow.forEach((cell, idx) => {
    const mapped = aliases[cell.replace(/\s+/g, '')] || aliases[cell];
    if (mapped) {
      headerMap.set(mapped, idx);
      hasHeader = true;
    }
  });

  const startRow = hasHeader ? 1 : 0;
  const col = (key: string, fallbackIdx: number) =>
    headerMap.has(key) ? headerMap.get(key)! : fallbackIdx;

  const valid: ParsedLettersRow[] = [];
  const errors: Array<{ row: number; reason: string }> = [];

  for (let i = startRow; i < records.length; i++) {
    const r = records[i];
    const rowNum = i + 1;
    const rawLetter = String(r[col('letter', 0)] || '').trim();
    const category = String(r[col('category', 1)] || 'معلومات عامة').trim() || 'معلومات عامة';
    const diffRaw = String(r[col('difficulty', 2)] || 'medium').trim().toLowerCase();
    const questionAr = String(r[col('questionAr', 3)] || '').trim();
    const answerAr = String(r[col('answerAr', 4)] || '').trim();
    const altRaw = String(r[col('altAnswers', 5)] || '').trim();
    const explanationAr = String(r[col('explanationAr', 6)] || '').trim();
    const activeRaw = String(r[col('isActive', 7)] || '1').trim().toLowerCase();

    const mappedLetter = rawLetter === 'ه' || rawLetter === 'هـ' ? 'هـ' : rawLetter === 'ا' || rawLetter === 'أ' || rawLetter === 'إ' || rawLetter === 'آ' ? 'أ' : rawLetter;

    if (!VALID_LETTERS.has(mappedLetter)) {
      errors.push({ row: rowNum, reason: `INVALID_LETTER: ${rawLetter || '(empty)'}` });
      continue;
    }
    if (questionAr.length < 6 || answerAr.length < 1) {
      errors.push({ row: rowNum, reason: 'MISSING_QUESTION_OR_ANSWER' });
      continue;
    }
    if (normalizeArabicLetter(answerAr.charAt(0)) !== normalizeArabicLetter(mappedLetter)) {
      errors.push({ row: rowNum, reason: `ANSWER_LETTER_MISMATCH (${answerAr})` });
      continue;
    }

    const difficulty: LettersDifficulty = VALID_DIFFICULTIES.has(diffRaw)
      ? (diffRaw as LettersDifficulty)
      : diffRaw === 'سهل'
      ? 'easy'
      : diffRaw === 'صعب'
      ? 'hard'
      : 'medium';

    const finalCategory = VALID_CATEGORIES.has(category) ? category : 'معلومات عامة';
    const altAnswers = altRaw
      ? altRaw
          .split(/[|،,;]+/)
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 8)
      : [];
    const isActive = !['0', 'false', 'no', 'hidden', 'مخفي'].includes(activeRaw);

    valid.push({
      letter: mappedLetter,
      category: finalCategory,
      difficulty,
      questionAr: questionAr.slice(0, 320),
      answerAr: answerAr.slice(0, 120),
      altAnswers,
      explanationAr: explanationAr.slice(0, 260),
      isActive,
    });
  }

  return { valid, errors };
}

export interface DuplicateGroup {
  type: 'exact' | 'similar';
  reason: string;
  items: Array<{
    id: string;
    letter: string;
    questionAr: string;
    answerAr: string;
    isActive: boolean;
  }>;
}

export function findDuplicateLettersQuestions(
  rows: Array<{ id: string; payload: LettersQuestion; isActive: boolean }>
): DuplicateGroup[] {
  const groups: DuplicateGroup[] = [];
  const exactMap = new Map<string, Array<{ id: string; payload: LettersQuestion; isActive: boolean }>>();

  for (const r of rows) {
    const normQ = normalizeArabicText(r.payload.questionAr || '');
    if (!normQ) continue;
    const list = exactMap.get(normQ) || [];
    list.push(r);
    exactMap.set(normQ, list);
  }

  const seenExactIds = new Set<string>();
  for (const [, list] of exactMap.entries()) {
    if (list.length > 1) {
      list.forEach((item) => seenExactIds.add(item.id));
      groups.push({
        type: 'exact',
        reason: 'تطابق نص السؤال بالكامل',
        items: list.map((item) => ({
          id: item.id,
          letter: item.payload.letter,
          questionAr: item.payload.questionAr,
          answerAr: item.payload.answerAr,
          isActive: item.isActive,
        })),
      });
    }
  }

  // Group by same letter + same normalized answer (often indicates duplicate concept!)
  const byLetterAnswer = new Map<string, Array<{ id: string; payload: LettersQuestion; isActive: boolean }>>();
  for (const r of rows) {
    if (seenExactIds.has(r.id)) continue;
    const key = `${r.payload.letter}::${normalizeArabicText(r.payload.answerAr || '')}`;
    if (!r.payload.answerAr) continue;
    const list = byLetterAnswer.get(key) || [];
    list.push(r);
    byLetterAnswer.set(key, list);
  }

  for (const [, list] of byLetterAnswer.entries()) {
    if (list.length < 2) continue;
    // Compare token overlap so legitimate distinct questions with same common answer aren't flagged unless very close
    for (let i = 0; i < list.length; i++) {
      const aTokens = new Set(normalizeArabicText(list[i].payload.questionAr).split(' ').filter((w) => w.length > 1));
      const close: Array<{ id: string; payload: LettersQuestion; isActive: boolean }> = [list[i]];
      for (let j = i + 1; j < list.length; j++) {
        const bTokens = new Set(normalizeArabicText(list[j].payload.questionAr).split(' ').filter((w) => w.length > 1));
        if (aTokens.size === 0 || bTokens.size === 0) continue;
        let inter = 0;
        for (const t of aTokens) if (bTokens.has(t)) inter++;
        const union = aTokens.size + bTokens.size - inter;
        if (union > 0 && inter / union >= 0.72) {
          close.push(list[j]);
        }
      }
      if (close.length > 1) {
        groups.push({
          type: 'similar',
          reason: `تشابه عالٍ لنفس الإجابة (${list[i].payload.answerAr})`,
          items: close.map((item) => ({
            id: item.id,
            letter: item.payload.letter,
            questionAr: item.payload.questionAr,
            answerAr: item.payload.answerAr,
            isActive: item.isActive,
          })),
        });
        break;
      }
    }
  }

  return groups;
}
