import json
import sys
from pathlib import Path

import pandas as pd


CSV_ENCODINGS = [
    "utf-8-sig",
    "utf-8",
    "gb18030",
    "gbk",
    "utf-16",
    "utf-16le",
    "utf-16be",
    "big5",
]


def normalize_dataframe(df: pd.DataFrame) -> dict:
    cleaned = df.fillna("")
    cleaned.columns = [str(col).replace("\ufeff", "").strip() for col in cleaned.columns]
    records = []

    for row in cleaned.to_dict(orient="records"):
        normalized = {}
        for key, value in row.items():
            normalized[str(key).strip()] = "" if value is None else str(value).strip()
        records.append(normalized)

    return {
        "headers": list(cleaned.columns),
        "rows": records,
    }


def parse_csv(path: Path) -> dict:
    errors = []
    for encoding in CSV_ENCODINGS:
        try:
            df = pd.read_csv(
                path,
                dtype=str,
                keep_default_na=False,
                encoding=encoding,
                sep=None,
                engine="python",
            )
            return normalize_dataframe(df)
        except Exception as exc:  # pragma: no cover
            errors.append(f"{encoding}: {exc}")

    raise RuntimeError("无法识别 CSV 编码或文件内容，尝试过: " + " | ".join(errors))


def parse_excel(path: Path) -> dict:
    df = pd.read_excel(path, dtype=str)
    return normalize_dataframe(df)


def parse_json_file(path: Path) -> dict:
    payload = json.loads(path.read_text(encoding="utf-8-sig"))
    if isinstance(payload, dict) and isinstance(payload.get("records"), list):
        rows = payload.get("records", [])
    elif isinstance(payload, list):
        rows = payload
    else:
        rows = []

    if not rows:
        return {"headers": [], "rows": []}

    headers = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        for key in row.keys():
            key_text = str(key).strip()
            if key_text and key_text not in headers:
                headers.append(key_text)

    normalized_rows = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        normalized = {}
        for header in headers:
            value = row.get(header, "")
            normalized[header] = "" if value is None else str(value).strip()
        normalized_rows.append(normalized)

    return {"headers": headers, "rows": normalized_rows}


def main() -> None:
    if len(sys.argv) < 2:
        raise SystemExit("missing file path")

    path = Path(sys.argv[1])
    suffix = path.suffix.lower()

    if suffix in {".xlsx", ".xls"}:
        payload = parse_excel(path)
    elif suffix in {".csv", ".txt"}:
        payload = parse_csv(path)
    elif suffix == ".json":
        payload = parse_json_file(path)
    else:
        raise SystemExit(f"unsupported import file type: {suffix}")

    sys.stdout.buffer.write(json.dumps(payload, ensure_ascii=False).encode("utf-8"))


if __name__ == "__main__":
    main()
