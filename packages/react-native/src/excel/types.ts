export type ExcelColumnRole =
  | 'fullName'
  | 'surname'
  | 'middleName'
  | 'givenName'
  | 'birthday'
  | 'documentCode'
  | 'gender'
  | 'passengerType'
  | 'issueDate'
  | 'expiryDate'
  | 'issuePlace';

export type ExcelReasonCode =
  | 'INVALID_XLSX'
  | 'UNSUPPORTED_LEGACY_XLS'
  | 'ZIP_BOMB_GUARD_TRIGGERED'
  | 'SHEET_NOT_FOUND'
  | 'AMBIGUOUS_NAME_COLUMN'
  | 'NEEDS_COLUMN_MAPPING'
  | 'CCCD_LEADING_ZERO_LOST'
  | 'CCCD_UNKNOWN_PROVINCE'
  | 'CCCD_DOB_MISMATCH'
  | 'CCCD_GENDER_MISMATCH'
  | 'DOB_INVALID'
  | 'DOB_OUT_OF_RANGE'
  | 'PAX_TYPE_AGE_MISMATCH'
  | 'MISSING_NAME'
  | 'DOC_CODE_UNRECOGNIZED'
  | 'TWO_DIGIT_YEAR'
  | 'INVALID_FLIGHT_DATE'
  | 'ISSUE_DATE_INVALID'
  | 'EXPIRY_DATE_INVALID'
  | 'DOC_EXPIRED';

export interface ExcelColumnMapping {
  readonly fullName?: number;
  /** Adjacent columns joined into a single full name (e.g. `[Họ, Đệm, Tên]`). */
  readonly nameParts?: readonly number[];
  /** Order of `nameParts` when joining into airline `SURNAME GIVEN_NAME`. */
  readonly nameOrder?: 'surname-first' | 'given-first';
  readonly birthday?: number;
  readonly documentCode?: number;
  /** Further document columns (e.g. passport next to CCCD), used when the first cell is empty. */
  readonly extraDocumentCodes?: readonly number[];
  readonly gender?: number;
  readonly passengerType?: number;
  /** Several columns when each document has its own (e.g. `Hạn CCCD`, `Hạn hộ chiếu`). */
  readonly issueDate?: number | readonly number[];
  readonly expiryDate?: number | readonly number[];
  /** May be the same column as `issueDate` (`Ngày cấp, nơi cấp`). */
  readonly issuePlace?: number | readonly number[];
}

export interface ExcelSheetSummary {
  readonly name: string;
  readonly index: number;
  readonly hidden: boolean;
}

export interface ExcelColumnCandidate {
  readonly column: number;
  readonly header: string;
  readonly roles: readonly ExcelColumnRole[];
}

export interface ExcelPassengerRow {
  /** 1-based Excel row number. */
  readonly rowNumber: number;
  readonly status: 'accepted' | 'review';
  readonly fullName?: string;
  readonly surname?: string;
  readonly givenName?: string;
  readonly gender?: 'M' | 'F';
  readonly passengerType?: 'ADT' | 'CHD' | 'INF';
  /** Timezone-free civil date (`YYYY-MM-DD`). */
  readonly birthday?: string;
  readonly documentType?: 'CCCD' | 'PASSPORT';
  readonly documentCode?: string;
  /** Issue date of the document (`YYYY-MM-DD`). */
  readonly issueDate?: string;
  /** Expiry date of the document (`YYYY-MM-DD`). */
  readonly expiryDate?: string;
  /** Issuing place of the document, as written in the file. */
  readonly issuePlace?: string;
  readonly reasons: readonly ExcelReasonCode[];
}

export interface ExcelReadOptions {
  /** Sheet name or 0-based index. Defaults to the first visible sheet. */
  readonly sheet?: string | number;
  /** Explicit column mapping overriding automatic column inference. */
  readonly mapping?: ExcelColumnMapping;
  /** Flight departure date (`YYYY-MM-DD`) for exact `ADT`/`CHD`/`INF` age bounds. */
  readonly flightDate?: string;
  /** Reference today date (`YYYY-MM-DD`); defaults to UTC today. */
  readonly today?: string;
  /** Safety limit on parsed rows (default `5000`). */
  readonly maxRows?: number;
  /** Safety limit on total uncompressed XML bytes (default `20 MB`). */
  readonly maxUncompressedBytes?: number;
  /** Safety limit on ZIP archive entries (default `200`). */
  readonly maxEntries?: number;
  /** Allow reading hidden worksheets when `sheet` is omitted (default `false`). */
  readonly includeHiddenSheets?: boolean;
}

export interface ExcelReadResult {
  readonly status: 'ok' | 'needs_mapping' | 'error';
  readonly sheetName?: string;
  readonly sheets: readonly ExcelSheetSummary[];
  /** 1-based row number detected as the header row, if any. */
  readonly headerRow?: number;
  readonly mapping?: ExcelColumnMapping;
  readonly columnCandidates: readonly ExcelColumnCandidate[];
  readonly passengers: readonly ExcelPassengerRow[];
  readonly reasons: readonly ExcelReasonCode[];
  readonly message?: string;
}
