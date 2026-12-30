import {
  foldAsciiLettersUpper,
  foldAsciiUpper,
  inspectCccdNumber,
  parseDdMmYyyy,
  splitName,
} from './normalize';
import type { IdDocGender, IdDocReasonCode } from './types';

export interface PrintedCardMetadata {
  readonly nationality?: string;
  readonly issueDate?: string;
  readonly issuePlace?: string;
  readonly expiryDate?: string;
  readonly placeOfOrigin?: string;
}

export interface ParsedPrintedVietnameseId extends PrintedCardMetadata {
  readonly documentCode: string;
  readonly originalFullName: string;
  readonly fullName: string;
  readonly surname?: string;
  readonly givenName?: string;
  readonly birthday?: string;
  readonly gender?: IdDocGender;
  readonly reasons: readonly IdDocReasonCode[];
}

// Hermes-safe non-lookbehind match (`Có giá trị đến22/02/2031` has no space before date).
const SLASH_DATE_RE =
  /(?:^|\D)(\d{1,2})\s?[./-]\s?(\d{1,2})\s?[./-]\s?(\d{4})(?:\D|$)/;
const SLASH_DATES_RE = /\d{1,2}\s?[./-]\s?\d{1,2}\s?[./-]\s?\d{4}/g;
/**
 * ML Kit reads digits of the small expiry date as letters (`đếnog/03/2O35`).
 * Only `dd/mm/yyyy` counts, and the result still has to be a real date.
 */
const LOOKALIKE_DATE_RE =
  /([\dOoQDgqlI]{2})\/([\dOoQDgqlI]{2})\/([\dOoQDgqlI]{4})(?![\dA-Za-z])/;

/** Ages at which Vietnamese ID cards expire. */
const CARD_EXPIRY_AGES = [14, 25, 40, 60];

const VN_LONG_DATE_RE =
  /NGAY\s+(\d{1,2})\s+THANG\s+(\d{1,2})\s+NAM\s+(\d{4})(?:\D|$)/;

const STOP_LABEL_RE =
  /\b(NOI\s+THUONG\s+TRU|NOI\s+CU\s+TRU|NOI\s+DANG\s+KY\s+KHAI\s+SINH|PLACE\s+OF\s+RESIDENCE|PLACE\s+OF\s+BIRTH|CO\s+GIA\s+TRI|DATE\s+OF\s+EXPIRY|NGAY\s+HET\s+HAN|NGAY\s+SINH|DATE\s+OF\s+BIRTH|NGAY\s+CAP|DATE\s+OF\s+ISSUE|NOI\s+CAP|PLACE\s+OF\s+ISSUE|GIOI\s+TINH|SEX|QUOC\s+TICH|NATIONALITY|QUE\s+QUAN|PLACE\s+OF\s+ORIGIN|DAC\s+DIEM|PERSONAL\s+IDENTIFICATION|HO\s+VA\s+TEN|FULL\s+NAME|SO\s+DINH\s+DANH|SO\s+(?:I\s+)?NO)\b/;

const PASSPORT_MARKER_RE =
  /\b(HO\s+CHIEU|PASSPORT|PASSEPORT|XUAT\s+NHAP\s+CANH|IMMIGRATION)\b/;

const EXCLUDED_DOC_RE =
  /\b(GIAY\s+PHEP\s+LAI\s+XE|DRIVING\s+LICEN|DRIVER\s+LICEN)\b/;

const NON_ISSUE_DATE_LINE_RE =
  /\b(SINH|BIRTH|HET\s+HAN|EXPIRY|EXPIRES|GIA\s+TRI)\b/;

/** Printed headings, which OCR can place next to the name label on a turned photo. */
const CARD_HEADING_RE =
  /\b(CONG\s+HOA\s+XA\s+HOI|DOC\s+LAP\s+TU\s+DO|SOCIALIST\s+REPUBLIC|INDEPENDENCE\s+FREEDOM|CAN\s+CU+OC|[IL]DENTITY\s+CARD)\b/;

function parseAnyCivilDate(raw: string): string | undefined {
  const slash = raw.match(SLASH_DATE_RE);
  if (slash) {
    const dd = slash[1]!.padStart(2, '0');
    const mm = slash[2]!.padStart(2, '0');
    const yyyy = slash[3]!;
    return parseDdMmYyyy(`${dd}${mm}${yyyy}`) ?? undefined;
  }
  const folded = foldAsciiUpper(raw);
  const longMatch = folded.match(VN_LONG_DATE_RE);
  if (longMatch) {
    const dd = longMatch[1]!.padStart(2, '0');
    const mm = longMatch[2]!.padStart(2, '0');
    const yyyy = longMatch[3]!;
    return parseDdMmYyyy(`${dd}${mm}${yyyy}`) ?? undefined;
  }
  const lookalike = raw.match(LOOKALIKE_DATE_RE);
  if (lookalike) {
    const digits = lookalike
      .slice(1)
      .join('')
      .replace(/[OoQD]/g, '0')
      .replace(/[gq]/g, '9')
      .replace(/[lI]/g, '1');
    return parseDdMmYyyy(digits) ?? undefined;
  }
  return undefined;
}

function cleanAfterColonOrLabel(line: string, labelPattern: RegExp): string {
  const colonIdx = line.indexOf(':');
  if (colonIdx !== -1) {
    return line.slice(colonIdx + 1).trim();
  }
  // OCR also reads the colon as a dot (`Full name.`).
  return line
    .replace(labelPattern, '')
    .replace(/^[\s.,:;/-]+/, '')
    .trim();
}

/**
 * Only returns ISO 3166-1 alpha-3 `'VNM'` from printed Vietnamese ID text so an
 * OCR typo like `"Việt Nan"` can never split dedupe keys or violate the type.
 */
function normalizePrintedNationality(raw: string): 'VNM' | undefined {
  const folded = foldAsciiLettersUpper(raw);
  if (/\b(VIET\s*NAM|VIETNAMESE|VNM)\b/.test(folded)) {
    return 'VNM';
  }
  return undefined;
}

function isLikelyLabelLine(line: string): boolean {
  const folded = foldAsciiLettersUpper(line);
  return STOP_LABEL_RE.test(folded) || line.includes('/');
}

/** Date printed on a line of its own. The slashes in `15/03/1995` do not make it a label. */
function parseUnlabelledDate(line: string | undefined): string | undefined {
  const rest = line?.replace(SLASH_DATE_RE, '').replace(LOOKALIKE_DATE_RE, '');
  if (!line || /[\dA-Z]/.test(foldAsciiUpper(rest ?? ''))) {
    return undefined;
  }
  return parseAnyCivilDate(line);
}

/** Which date a label line asks for, when the date itself is not on that line. */
function emptyDateLabel(line: string | undefined): string | undefined {
  if (!line || parseAnyCivilDate(line)) {
    return undefined;
  }
  const folded = foldAsciiUpper(line);
  if (/\b(SINH|BIRTH)\b/.test(folded)) {
    return 'birth';
  }
  if (/\b(HET\s+HAN|EXPIRY|GIA\s+TRI)\b/.test(folded)) {
    return 'expiry';
  }
  return isIssueDateLabel(folded) ? 'issue' : undefined;
}

/** Date next to its label: on the same line, or alone on the line below. */
function dateAtLabel(
  lines: readonly string[],
  index: number
): string | undefined {
  const inline = parseAnyCivilDate(lines[index]!);
  if (inline) {
    return inline;
  }
  // Two different labels in a row: the date below belongs to the first one.
  const above = emptyDateLabel(lines[index - 1]);
  if (above && above !== emptyDateLabel(lines[index])) {
    return undefined;
  }
  const next = lines[index + 1]?.trim();
  return (
    parseUnlabelledDate(next) ??
    (next && !isLikelyLabelLine(next) ? parseAnyCivilDate(next) : undefined)
  );
}

/**
 * Passports print `Date of issue` and `Date of expiry` side by side, so OCR can read both labels first and
 * both dates after them. A document is issued before it expires, which tells the two dates apart.
 */
function findIssueExpiryPair(
  lines: readonly string[]
): { issueDate: string; expiryDate: string } | undefined {
  const isIssue = (line: string): boolean =>
    /\b(NGAY\s+CAP|DATE\s+OF\s+ISSUE)\b/.test(foldAsciiUpper(line));
  const isExpiry = (line: string): boolean =>
    /\b(HET\s+HAN|EXPIRY|GIA\s+TRI)\b/.test(foldAsciiUpper(line));
  for (let i = 0; i < lines.length; i += 1) {
    let next = i;
    while (
      next < lines.length &&
      (isIssue(lines[next]!) || isExpiry(lines[next]!)) &&
      !parseAnyCivilDate(lines[next]!)
    ) {
      next += 1;
    }
    const labels = lines.slice(i, next);
    if (!labels.some(isIssue) || !labels.some(isExpiry)) {
      i = Math.max(i, next - 1);
      continue;
    }
    // Both dates on one line, or on a line each. A third date means a layout this cannot tell apart.
    const dates: (string | undefined)[] = [];
    for (let row = next; row < lines.length; row += 1) {
      const found = lines[row]!.match(SLASH_DATES_RE);
      if (!found) {
        break;
      }
      dates.push(...found.map(parseAnyCivilDate));
    }
    const [first, second] = dates;
    if (dates.length === 2 && first && second && first !== second) {
      return first < second
        ? { issueDate: first, expiryDate: second }
        : { issueDate: second, expiryDate: first };
    }
    return undefined;
  }
  return undefined;
}

/**
 * OCR often splits `Date of birth:` and the date into two lines, and on a tilted
 * card the date can come first or a few lines away. The CCCD number holds the
 * birth year, so it tells the date of birth from the expiry date.
 */
function findBirthday(
  lines: readonly string[],
  birthYear: number | undefined,
  otherDates: readonly (string | undefined)[]
): string | undefined {
  const isBirthYear = (iso: string | undefined): iso is string =>
    iso !== undefined && Number(iso.slice(0, 4)) === birthYear;

  const labelIdx = lines.findIndex((line) =>
    /\b(NGAY\s+SINH|DATE\s+OF\s+BIRTH)\b/.test(foldAsciiUpper(line))
  );
  let atLabel: string | undefined;
  if (labelIdx !== -1) {
    atLabel = dateAtLabel(lines, labelIdx);
    if (isBirthYear(atLabel)) {
      return atLabel;
    }
  }

  const candidates = new Set(
    lines
      .map(parseUnlabelledDate)
      .filter(isBirthYear)
      .filter((iso) => !otherDates.includes(iso))
  );
  if (candidates.size === 1) {
    return [...candidates][0];
  }
  return otherDates.includes(atLabel) ? undefined : atLabel;
}

/** The expiry date falls on the birthday, so it is found even when its label is misread. */
function findExpiryDate(
  lines: readonly string[],
  birthday: string
): string | undefined {
  const birthYear = Number(birthday.slice(0, 4));
  return lines
    .map(parseAnyCivilDate)
    .find(
      (iso) =>
        iso?.slice(4) === birthday.slice(4) &&
        CARD_EXPIRY_AGES.includes(Number(iso.slice(0, 4)) - birthYear)
    );
}

/**
 * The line below the label, or the closest all-capitals line after it when OCR
 * put a heading or another label in between.
 */
function findFullName(
  lines: readonly string[],
  index: number
): string | undefined {
  const isName = (value: string): boolean => {
    const folded = foldAsciiLettersUpper(value);
    return (
      folded.length >= 2 &&
      !/\d/.test(value) &&
      !STOP_LABEL_RE.test(folded) &&
      !CARD_HEADING_RE.test(folded)
    );
  };
  const value = extractInlineOrNextValue(
    lines,
    index,
    /^(.*?(?:họ\s*và\s*tên(?:\s*\/\s*full\s*name)?|full\s*name)\s*[:/-]*)/i
  );
  if (value && isName(value)) {
    return value;
  }
  return lines
    .slice(index + 1, index + 5)
    .map((line) => line.trim())
    .find(
      (line) =>
        line.includes(' ') && line === line.toUpperCase() && isName(line)
    );
}

function isIssueDateLabel(folded: string): boolean {
  if (NON_ISSUE_DATE_LINE_RE.test(folded)) {
    return false;
  }
  if (/\b(NGAY\s+CAP|DATE\s+OF\s+ISSUE|DATE\s+MONTH\s+YEAR)\b/.test(folded)) {
    return true;
  }
  // Accept `Ngày, tháng, năm` ONLY when followed by `cấp`, `date month year`, or end-of-line
  // (never `Ngày, tháng, năm sinh` or `Ngày, tháng, năm hết hạn` on 2024 cards).
  if (/\bNGAY\s+THANG\s+NAM(?:\s+CAP)?\s*$/.test(folded)) {
    return true;
  }
  return VN_LONG_DATE_RE.test(folded);
}

function extractInlineOrNextValue(
  lines: readonly string[],
  index: number,
  labelPattern: RegExp
): string | undefined {
  const inline = cleanAfterColonOrLabel(lines[index]!, labelPattern);
  if (inline && !STOP_LABEL_RE.test(foldAsciiLettersUpper(inline))) {
    return inline;
  }
  const next = lines[index + 1]?.trim();
  if (next && !isLikelyLabelLine(next)) {
    return next;
  }
  return undefined;
}

function hasVietnameseCardMarkers(textLines: readonly string[]): boolean {
  const joined = textLines.map(foldAsciiLettersUpper).join(' ');
  if (EXCLUDED_DOC_RE.test(joined) || PASSPORT_MARKER_RE.test(joined)) {
    return false;
  }
  return (
    joined.includes('CAN CUOC CONG DAN') ||
    joined.includes('THE CAN CUOC') ||
    // OCR reads `Identity` as `ldentity` and `CƯỚC` as `CUƯỚC`.
    /\b[IL]DENTITY\s+CARD/.test(joined) ||
    /\bCAN\s+CU+OC\b/.test(joined)
  );
}

function detectCanonicalIssuePlace(
  textLines: readonly string[]
): string | undefined {
  const joined = textLines.map(foldAsciiUpper).join(' ');
  if (
    joined.includes('CUC CANH SAT QUAN LY HANH CHINH VE TRAT TU XA HOI') ||
    (joined.includes('CANH SAT QUAN LY HANH CHINH') &&
      joined.includes('TRAT TU XA HOI'))
  ) {
    return 'Cục Cảnh sát quản lý hành chính về trật tự xã hội';
  }
  if (
    joined.includes('BO CONG AN') ||
    joined.includes('MINISTRY OF PUBLIC SECURITY')
  ) {
    return 'Bộ Công an';
  }
  return undefined;
}

/**
 * Extracts optional printed-card metadata (front & back) to enrich QR/MRZ scans
 * without logging PII or mutating verified QR/MRZ identity fields.
 */
export function extractPrintedCardMetadata(
  textLines: readonly string[]
): PrintedCardMetadata {
  let nationality: string | undefined;
  let issueDate: string | undefined;
  let issuePlace: string | undefined;
  let expiryDate: string | undefined;
  let placeOfOrigin: string | undefined;

  for (let i = 0; i < textLines.length; i += 1) {
    const line = textLines[i]!.trim();
    if (!line) {
      continue;
    }
    const folded = foldAsciiUpper(line);
    const nextLine = textLines[i + 1]?.trim() ?? '';

    if (!nationality && /\b(QUOC\s+TICH|NATIONALITY)\b/.test(folded)) {
      const stripped = line
        .replace(
          /^.*?(?:quốc\s*tịch(?:\s*\/\s*nationality)?|nationality)\s*[:/-]*/i,
          ''
        )
        .trim();
      const val =
        stripped && !STOP_LABEL_RE.test(foldAsciiLettersUpper(stripped))
          ? stripped
          : !isLikelyLabelLine(nextLine)
            ? nextLine
            : '';
      if (val) {
        nationality = normalizePrintedNationality(val);
      }
    }

    if (
      !expiryDate &&
      /\b(CO\s+GIA\s+TRI|DATE\s+OF\s+EXPIRY|NGAY\s+HET\s+HAN)\b/.test(folded) &&
      !/\b(NGAY\s+CAP|DATE\s+OF\s+ISSUE)\b/.test(folded)
    ) {
      expiryDate = dateAtLabel(textLines, i);
    }

    if (!issueDate && isIssueDateLabel(folded)) {
      // Never looks past another label, so two stacked labels cannot steal the
      // following expiry/DOB date into `issueDate`.
      issueDate = dateAtLabel(textLines, i);
    }

    if (!issuePlace && /\b(NOI\s+CAP|PLACE\s+OF\s+ISSUE)\b/.test(folded)) {
      const stripped = line
        .replace(
          /^.*?(?:nơi\s*cấp(?:\s*\/\s*place\s+of\s+issue)?|place\s+of\s+issue)\s*[:/-]*/i,
          ''
        )
        .trim();
      const collected: string[] = [];
      if (stripped && !STOP_LABEL_RE.test(foldAsciiLettersUpper(stripped))) {
        collected.push(stripped);
      }
      if (collected.length === 0) {
        for (let j = i + 1; j < Math.min(textLines.length, i + 3); j += 1) {
          const candidate = textLines[j]!.trim();
          if (
            !candidate ||
            isLikelyLabelLine(candidate) ||
            candidate.includes('<')
          ) {
            break;
          }
          collected.push(candidate);
        }
      }
      const joinedVal = collected.join(' ').replace(/\s+/g, ' ').trim();
      if (joinedVal.length >= 2) {
        issuePlace = joinedVal;
      }
    }

    if (!placeOfOrigin && /\b(QUE\s+QUAN|PLACE\s+OF\s+ORIGIN)\b/.test(folded)) {
      const inline = line
        .replace(
          /^.*?(?:quê\s*quán(?:\s*[/|Il]?\s*place\s+of\s+[a-z]+)?|place\s+of\s+origin)[\s.,:;/-]*/i,
          ''
        )
        .trim();
      const collected: string[] = [];
      let startIdx = i + 1;
      if (inline && !STOP_LABEL_RE.test(foldAsciiLettersUpper(inline))) {
        collected.push(inline);
        // Continue to next line if the inline value ends with a comma or has <2 commas.
        const inlineComplete =
          !inline.endsWith(',') && (inline.match(/,/g) ?? []).length >= 2;
        if (inlineComplete) {
          startIdx = textLines.length;
        }
      }
      for (let j = startIdx; j < Math.min(textLines.length, i + 3); j += 1) {
        const candidate = textLines[j]!.trim();
        if (/PLACE\s+OF\s+O/.test(foldAsciiLettersUpper(candidate))) {
          continue; // The English half of this label, on its own line.
        }
        if (!candidate || isLikelyLabelLine(candidate)) {
          break;
        }
        collected.push(candidate);
        if (
          !candidate.endsWith(',') &&
          (collected.join(' ').match(/,/g) ?? []).length >= 2
        ) {
          break;
        }
      }
      const joined = collected
        .map((part) => part.replace(/,\s*$/, '').trim())
        .filter(Boolean)
        .join(', ')
        .replace(/\s+/g, ' ')
        .trim();
      if (joined.length >= 2) {
        placeOfOrigin = joined;
      }
    }
  }

  const pair = findIssueExpiryPair(textLines);
  if (pair) {
    ({ issueDate, expiryDate } = pair);
  }

  if (!issuePlace) {
    issuePlace = detectCanonicalIssuePlace(textLines);
  }

  return {
    ...(nationality !== undefined ? { nationality } : {}),
    ...(issueDate !== undefined ? { issueDate } : {}),
    ...(issuePlace !== undefined ? { issuePlace } : {}),
    ...(expiryDate !== undefined ? { expiryDate } : {}),
    ...(placeOfOrigin !== undefined ? { placeOfOrigin } : {}),
  };
}

/**
 * Extracts back-side Vietnamese CCCD / Thẻ Căn cước metadata (`issueDate`, `issuePlace`,
 * `expiryDate`) when MRZ/QR fails on the back-side image. Always flagged `review`.
 *
 * Strictly rejects passports, driving licences, and front-side-only cards (e.g.
 * `"Personal identification number"` on Thẻ Căn cước 2024 front).
 */
export function parsePrintedVietnameseBackMetadata(
  textLines: readonly string[]
): PrintedCardMetadata | null {
  const joined = textLines.map(foldAsciiUpper).join(' ');
  if (EXCLUDED_DOC_RE.test(joined) || PASSPORT_MARKER_RE.test(joined)) {
    return null;
  }
  // Reject cards that look like a CCCD front side (contains full name or DOB labels).
  if (
    /\b(HO\s+VA\s+TEN|FULL\s+NAME|NGAY\s+SINH|DATE\s+OF\s+BIRTH|SO\s+DINH\s+DANH)\b/.test(
      joined
    )
  ) {
    return null;
  }
  const looksLikeBack =
    joined.includes('NGAY CAP') ||
    joined.includes('NOI CAP') ||
    joined.includes('PLACE OF ISSUE') ||
    joined.includes('DATE OF ISSUE') ||
    joined.includes('BO CONG AN') ||
    joined.includes('CANH SAT QUAN LY HANH CHINH') ||
    joined.includes('DAC DIEM NHAN DANG') ||
    (joined.includes('PERSONAL IDENTIFICATION') &&
      !joined.includes('PERSONAL IDENTIFICATION NUMBER'));
  if (!looksLikeBack) {
    return null;
  }
  const meta = extractPrintedCardMetadata(textLines);
  if (!meta.issueDate && !meta.issuePlace && !meta.expiryDate) {
    return null;
  }
  return meta;
}

/**
 * Printed-text fallback parser for Vietnamese CCCD / Thẻ Căn cước when both QR
 * and MRZ fail (e.g. blurry/glared/low-res photos).
 *
 * ALWAYS flagged for human verification (`PRINTED_TEXT_FALLBACK` → `review`).
 * Never calls `model.pnr2` and never logs PII.
 */
export function parsePrintedVietnameseId(
  textLines: readonly string[]
): ParsedPrintedVietnameseId | null {
  if (!hasVietnameseCardMarkers(textLines)) {
    return null;
  }

  let documentCode: string | undefined;
  let originalFullName: string | undefined;
  let gender: IdDocGender | undefined;

  for (let i = 0; i < textLines.length; i += 1) {
    const line = textLines[i]!.trim();
    if (!line) {
      continue;
    }
    const folded = foldAsciiUpper(line);
    const nextLine = textLines[i + 1]?.trim() ?? '';

    if (!documentCode) {
      const m = line.replace(/\s+/g, ' ').match(/\b(\d{12})\b/);
      if (m) {
        documentCode = m[1];
      }
    }

    if (!originalFullName && /\b(HO\s+VA\s+TEN|FULL\s+NAME)\b/.test(folded)) {
      originalFullName = findFullName(textLines, i)
        ?.replace(/\s+/g, ' ')
        .replace(/[\s.,:;]+$/, '')
        .trim();
    }

    if (!gender && /\b(GIOI\s+TINH|SEX)\b/.test(folded)) {
      // Strip trailing nationality and stray `Việt Nam` so `"Nam"` never flips female -> `'M'`.
      const strippedGender = line
        .replace(/^.*?(?:giới\s*tính(?:\s*\/\s*sex)?|sex)\s*[:/-]*/i, '')
        .replace(/(?:quốc\s*tịch|nationality).*$/i, '')
        .trim();
      const rawCandidate =
        strippedGender || (!isLikelyLabelLine(nextLine) ? nextLine : '');
      const token = foldAsciiLettersUpper(rawCandidate).replace(
        /\bVIET\s*NAM\b/g,
        ''
      );
      if (/\b(NU|FEMALE)\b/.test(token)) {
        gender = 'F';
      } else if (/\b(NAM|MALE)\b/.test(token)) {
        gender = 'M';
      }
    }
  }

  if (!documentCode || !originalFullName) {
    return null;
  }

  const fullName = foldAsciiLettersUpper(originalFullName);
  if (fullName.length < 2) {
    return null;
  }

  const reasons: IdDocReasonCode[] = ['PRINTED_TEXT_FALLBACK'];
  const inspection = inspectCccdNumber(documentCode);
  const meta = extractPrintedCardMetadata(textLines);
  const birthday = findBirthday(textLines, inspection.birthYear, [
    meta.issueDate,
    meta.expiryDate,
  ]);
  const expiryDate =
    meta.expiryDate ??
    (birthday ? findExpiryDate(textLines, birthday) : undefined);
  if (!inspection.validProvince) {
    reasons.push('CCCD_UNKNOWN_PROVINCE');
  }
  if (
    inspection.birthYear !== undefined &&
    birthday !== undefined &&
    Number(birthday.slice(0, 4)) !== inspection.birthYear
  ) {
    reasons.push('CCCD_DOB_MISMATCH');
  }
  if (
    inspection.gender !== undefined &&
    gender !== undefined &&
    gender !== inspection.gender
  ) {
    reasons.push('CCCD_GENDER_MISMATCH');
  }

  const { surname, givenName } = splitName(fullName);

  return {
    documentCode,
    originalFullName,
    fullName,
    ...(surname !== undefined ? { surname } : {}),
    ...(givenName !== undefined ? { givenName } : {}),
    ...(birthday !== undefined ? { birthday } : {}),
    ...(gender !== undefined ? { gender } : {}),
    nationality: meta.nationality ?? 'VNM',
    ...(meta.issueDate !== undefined ? { issueDate: meta.issueDate } : {}),
    ...(meta.issuePlace !== undefined ? { issuePlace: meta.issuePlace } : {}),
    ...(expiryDate !== undefined ? { expiryDate } : {}),
    ...(meta.placeOfOrigin !== undefined
      ? { placeOfOrigin: meta.placeOfOrigin }
      : {}),
    reasons,
  };
}
