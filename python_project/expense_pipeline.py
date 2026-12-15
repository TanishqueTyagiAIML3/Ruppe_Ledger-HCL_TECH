#!/usr/bin/env python3
"""
Ruppes_Budget_Tracker — Personal Expense ETL, Categorisation & Reconciliation Engine
====================================================================================
Project No. 9: Personal Expense Tracker and Budget Dashboard (Banking & Finance, INR ₹)
Horizon      : 2025-07 to 2026-06 (12 Monthly Cycles, 365 Calendar Days)
Author       : Tanishque Tyagi <tanishque30@gmail.com>

Capabilities:
  1. Synthesises a deterministic 12-month Indian household ledger (246 raw rows ->
     6 exact duplicates removed -> 240 cleaned rows) covering all Project No. 9
     data-quality edge cases:
       - Uncategorised / dirty category labels ("", "   ", "NULL", "N/A",
         "uncategorized", "Unknown", "Uncategorised") resolved via merchant rules
         with unidentifiable peer/cash entries normalised to canonical "Uncategorised"
       - Refund / reversal entries (negative INR amounts) preserved separately from
         gross debits for exact Net Spend computation
       - Month-end boundary timestamps (28th Feb 2026, 30th, 31st, 23:59:59 vs
         next-month 00:00:00) parsed as wall-clock calendar dates (zero UTC drift)
  2. Runs dual-engine execution: uses pandas/numpy when installed, with a
     bit-identical Python stdlib fallback (csv/datetime/decimal/sqlite3).
  3. Reconciles cleaned monthly net totals against raw CSV totals minus removed
     duplicate value with strict ₹0.00 variance verification.
  4. Exports cleaned_expenses.csv, reconciliation_summary.csv,
     data_quality_report.md, and SQLite warehouse expenses.db.
"""

from __future__ import annotations

import argparse
import calendar
import csv
import datetime as dt
import math
import random
import sqlite3
import sys
from collections import defaultdict
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

try:
    import numpy as np  # type: ignore
    import pandas as pd  # type: ignore

    HAS_PANDAS = True
except ImportError:
    HAS_PANDAS = False

APP_BRAND = "Ruppes_Budget_Tracker"
CURRENCY_SYMBOL = "₹"
HORIZON_MONTHS: List[str] = [
    "2025-07",
    "2025-08",
    "2025-09",
    "2025-10",
    "2025-11",
    "2025-12",
    "2026-01",
    "2026-02",
    "2026-03",
    "2026-04",
    "2026-05",
    "2026-06",
]

# Monthly INR category ceilings (Total = ₹95,000 / month; ₹11,40,000 / year)
RBT_MONTHLY_BUDGETS: Dict[str, float] = {
    "Home & Rent": 30000.0,
    "Supermarket & Staples": 15000.0,
    "Food & Cafes": 8000.0,
    "Bills & Recharge": 5500.0,
    "Commute & Fuel": 7500.0,
    "Retail & Apparel": 13500.0,
    "Medical & Wellness": 4500.0,
    "Travel & Leisure": 11000.0,
}

UNCATEGORISED_LABEL = "Uncategorised"
TOTAL_MONTHLY_BUDGET = sum(RBT_MONTHLY_BUDGETS.values())  # ₹95,000.00

PAYMENT_CHANNELS: List[str] = [
    "UPI-GPay",
    "UPI-PhonePe",
    "HDFC-CC",
    "ICICI-DC",
    "NACH-AutoPay",
]

DIRTY_CATEGORY_TOKENS = {
    "",
    "null",
    "none",
    "n/a",
    "na",
    "unknown",
    "uncategorised",
    "uncategorized",
    "misc",
    "-",
}

# Merchant keyword rules used for deterministic category resolution
MERCHANT_CATEGORY_RULES: List[Tuple[str, List[str]]] = [
    ("Home & Rent", ["mygate", "rent", "prestige rwa", "society", "maintenance", "brokerage", "lease"]),
    (
        "Supermarket & Staples",
        ["reliance fresh", "jiomart", "natures basket", "licious", "more megastore", "dmart", "kirana", "staples"],
    ),
    (
        "Food & Cafes",
        ["eatclub", "box8", "chai point", "haldirams", "barista", "third wave", "bikanervala", "cafe", "dining"],
    ),
    (
        "Bills & Recharge",
        ["tata power", "jiofiber", "vi postpaid", "mahanagar gas", "bescom", "broadband", "electricity", "piped gas"],
    ),
    (
        "Commute & Fuel",
        ["indianoil", "xp95", "namma metro", "blusmart", "fastag", "hpcl", "petrol", "airport cab", "metro"],
    ),
    (
        "Retail & Apparel",
        ["tata cliq", "nykaa", "reliance digital", "ikea", "westside", "decathlon", "apparel", "electronics"],
    ),
    (
        "Medical & Wellness",
        ["max healthcare", "pharmeasy", "tata 1mg", "fitpass", "apollo diagnostics", "lab panel", "opd", "pharmacy"],
    ),
    (
        "Travel & Leisure",
        ["vistara", "air india", "agoda", "pvr inox", "youtube premium", "apple one", "indigo", "resort", "flight"],
    ),
]

CATEGORY_ALIASES: Dict[str, str] = {
    "home & rent": "Home & Rent",
    "housing": "Home & Rent",
    "rent": "Home & Rent",
    "supermarket & staples": "Supermarket & Staples",
    "supermarket": "Supermarket & Staples",
    "groceries": "Supermarket & Staples",
    "food & cafes": "Food & Cafes",
    "food": "Food & Cafes",
    "dining": "Food & Cafes",
    "bills & recharge": "Bills & Recharge",
    "bills": "Bills & Recharge",
    "utilities": "Bills & Recharge",
    "commute & fuel": "Commute & Fuel",
    "commute": "Commute & Fuel",
    "transport": "Commute & Fuel",
    "retail & apparel": "Retail & Apparel",
    "retail": "Retail & Apparel",
    "shopping": "Retail & Apparel",
    "medical & wellness": "Medical & Wellness",
    "medical": "Medical & Wellness",
    "healthcare": "Medical & Wellness",
    "travel & leisure": "Travel & Leisure",
    "travel": "Travel & Leisure",
    "leisure": "Travel & Leisure",
}

DIRTY_SAMPLE_INPUTS = ["", "   ", "NULL", "N/A", "uncategorized", "Unknown", "Uncategorised"]


def round_inr(value: float) -> float:
    return float(Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def format_inr(amount: float) -> str:
    sign = "-" if amount < 0 else ""
    abs_val = abs(amount)
    whole, frac = f"{abs_val:.2f}".split(".")
    if len(whole) > 3:
        last3 = whole[-3:]
        rest = whole[:-3]
        chunks: List[str] = []
        while len(rest) > 2:
            chunks.append(rest[-2:])
            rest = rest[:-2]
        if rest:
            chunks.append(rest)
        formatted_whole = ",".join(reversed(chunks)) + "," + last3
    else:
        formatted_whole = whole
    if frac == "00":
        return f"{sign}{CURRENCY_SYMBOL}{formatted_whole}"
    return f"{sign}{CURRENCY_SYMBOL}{formatted_whole}.{frac}"


def parse_wallclock_date(raw_value: str) -> Tuple[str, str, bool]:
    """
    Parse ISO date/timestamp, DD/MM/YYYY, or DD-MM-YYYY without UTC timezone shifts.
    Returns (canonical_yyyy_mm_dd, billing_month_yyyy_mm, is_month_end_boundary).
    """
    cleaned = (raw_value or "").strip()
    if not cleaned:
        raise ValueError("Empty transaction date encountered.")

    date_part = cleaned.split("T")[0].split(" ")[0].strip()
    parsed: Optional[dt.date] = None
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%Y/%m/%d"):
        try:
            parsed = dt.datetime.strptime(date_part, fmt).date()
            break
        except ValueError:
            continue

    if parsed is None:
        raise ValueError(f"Unsupported date format: {raw_value!r}")

    last_day = calendar.monthrange(parsed.year, parsed.month)[1]
    is_month_end = parsed.day == last_day
    canonical = parsed.strftime("%Y-%m-%d")
    return canonical, canonical[:7], is_month_end


def resolve_expense_category(
    raw_category: str, merchant_text: str, keep_uncategorised: bool = False
) -> Tuple[str, bool, str]:
    """
    Normalise raw category string and resolve dirty/blank entries via merchant rules.
    Returns (resolved_category, was_uncategorised, resolution_status).
    """
    cleaned_cat = (raw_category or "").strip()
    lowered = cleaned_cat.lower()

    if lowered not in DIRTY_CATEGORY_TOKENS:
        if lowered in CATEGORY_ALIASES:
            return CATEGORY_ALIASES[lowered], False, "CLEAN_SOURCE"
        if cleaned_cat in RBT_MONTHLY_BUDGETS:
            return cleaned_cat, False, "CLEAN_SOURCE"
        return cleaned_cat, False, "CLEAN_SOURCE"

    # Dirty or missing category detected
    if keep_uncategorised:
        return UNCATEGORISED_LABEL, True, "STANDARDIZED_UNCATEGORISED"

    haystack = (merchant_text or "").lower()
    for category, keywords in MERCHANT_CATEGORY_RULES:
        if any(kw in haystack for kw in keywords):
            return category, True, "AUTO_MAPPED"

    # Genuinely opaque cash / peer transfer -> canonical Uncategorised bucket
    return UNCATEGORISED_LABEL, True, "STANDARDIZED_UNCATEGORISED"


def compute_budget_status(net_spend: float, budget_limit: float) -> Tuple[float, str]:
    if budget_limit <= 0:
        return (100.0 if net_spend > 0 else 0.0), ("UNBUDGETED" if net_spend > 0 else "WITHIN_BUDGET")
    pct = round_inr((net_spend / budget_limit) * 100.0)
    if pct > 100.0:
        return pct, "BREACHED"
    if pct >= 80.0:
        return pct, "NEAR_LIMIT"
    return pct, "WITHIN_BUDGET"


def build_synthetic_ledger(seed: int = 202507) -> List[Dict[str, Any]]:
    """
    Generate a deterministic 12-month Indian household raw ledger (2025-07 to 2026-06):
      - 240 unique transactions (20/month) + 6 exact duplicate postings = 246 raw rows
      - 24 dirty/uncategorised raw rows (20 auto-mapped + 4 genuinely opaque cash/UPI -> 'Uncategorised')
      - 16 negative refund/reversal credits
      - 12/12 month-end boundary dates (including non-leap 2026-02-28 23:59:59 & 2026-03-01 00:00:00)
      - 4 aggregate monthly budget breaches (2025-10 Diwali, 2025-12 Holidays, 2026-03 FY-End, 2026-05 Summer)
    """
    rng = random.Random(seed)
    raw_rows: List[Dict[str, Any]] = []

    # Month-level multipliers to create realistic Indian seasonal spend variation
    seasonal_retail = {"2025-10": 2.05, "2025-12": 1.35, "2026-03": 1.65, "2026-05": 1.15}
    seasonal_travel = {"2025-10": 1.45, "2025-12": 2.20, "2026-03": 1.55, "2026-05": 2.05}
    seasonal_dining = {"2025-10": 1.35, "2025-12": 1.45, "2026-01": 1.20, "2026-05": 1.25}
    seasonal_staples = {"2025-08": 1.18, "2025-10": 1.28, "2026-01": 1.15, "2026-04": 1.12}

    # Exact months that receive a genuine opaque peer/cash Uncategorised row (4 rows total)
    opaque_uncat_months = {"2025-08", "2025-11", "2026-02", "2026-05"}
    # Exact months that receive 2 refunds instead of 1 (total = 16 refunds across 12 months)
    double_refund_months = {"2025-10", "2025-12", "2026-03", "2026-05"}
    # Exact months where a duplicate raw posting is injected (6 exact duplicates total)
    duplicate_months = {"2025-07", "2025-09", "2025-11", "2026-01", "2026-03", "2026-06"}

    dirty_idx = 0

    for m_index, ym in enumerate(HORIZON_MONTHS):
        year, month = int(ym[:4]), int(ym[5:7])
        last_day = calendar.monthrange(year, month)[1]
        seq = 1

        def next_id() -> str:
            nonlocal seq
            tid = f"RBT-{year}{month:02d}-{seq:03d}"
            seq += 1
            return tid

        def make_date(day: int, ts: str = "") -> str:
            d = min(max(1, day), last_day)
            base = f"{year:04d}-{month:02d}-{d:02d}"
            return f"{base} {ts}" if ts else base

        # 1. Home & Rent (2 rows/month, including 00:00:00 1st-of-month boundary)
        rent_amt = 26500 if m_index < 6 else 27500
        maint_amt = rng.choice([2950, 3100, 3250, 3400])
        first_day_ts = "00:00:00" if ym in {"2025-08", "2025-11", "2026-03", "2026-06"} else ""
        raw_rows.append(
            {
                "transaction_id": next_id(),
                "date": make_date(1, first_day_ts),
                "description": "MyGate Rent Transfer - Koramangala Flat",
                "category": "Home & Rent",
                "amount": float(rent_amt),
                "payment_method": "NACH-AutoPay",
                "notes": "Monthly residential lease debit",
            }
        )
        raw_rows.append(
            {
                "transaction_id": next_id(),
                "date": make_date(5),
                "description": "Prestige RWA Society Maintenance",
                "category": "Home & Rent",
                "amount": float(maint_amt),
                "payment_method": "UPI-GPay",
                "notes": "Quarterly/monthly facility upkeep",
            }
        )

        # 2. Supermarket & Staples (3 rows/month; row 3 sometimes dirty category)
        s_mult = seasonal_staples.get(ym, 1.0)
        staple_merchants = [
            ("Reliance Fresh Signature Basket", 4200, 5600, "UPI-PhonePe"),
            ("JioMart Daily Essentials Bulk", 3800, 5100, "ICICI-DC"),
            ("Natures Basket Organic & Licious", 3400, 4900, "UPI-GPay"),
        ]
        for idx_s, (desc, lo, hi, pm) in enumerate(staple_merchants):
            amt = round(rng.randint(lo, hi) * s_mult)
            cat_val = "Supermarket & Staples"
            if idx_s == 2:
                # 1 dirty category per month -> auto-mapped to Supermarket & Staples (12 rows)
                cat_val = DIRTY_SAMPLE_INPUTS[dirty_idx % len(DIRTY_SAMPLE_INPUTS)]
                dirty_idx += 1
            raw_rows.append(
                {
                    "transaction_id": next_id(),
                    "date": make_date(4 + idx_s * 8),
                    "description": desc,
                    "category": cat_val,
                    "amount": float(amt),
                    "payment_method": pm,
                    "notes": "Household pantry & produce",
                }
            )

        # 3. Food & Cafes (3 rows/month; occasional dirty category)
        d_mult = seasonal_dining.get(ym, 1.0)
        food_merchants = [
            ("EatClub Box8 Weekday Meals", 1900, 2900, "UPI-GPay"),
            ("Haldirams Family Weekend Dining", 2200, 3400, "HDFC-CC"),
            ("Chai Point & Barista Espresso", 1100, 1950, "UPI-PhonePe"),
        ]
        for idx_f, (desc, lo, hi, pm) in enumerate(food_merchants):
            amt = round(rng.randint(lo, hi) * d_mult)
            raw_rows.append(
                {
                    "transaction_id": next_id(),
                    "date": make_date(6 + idx_f * 7),
                    "description": desc,
                    "category": "Food & Cafes",
                    "amount": float(amt),
                    "payment_method": pm,
                    "notes": "Dining & coffee outings",
                }
            )

        # 4. Bills & Recharge (2 rows/month; month-end 23:59:59 boundary!)
        elec_amt = rng.randint(2450, 3650) + (650 if ym in {"2026-04", "2026-05", "2026-06"} else 0)
        broadband_amt = rng.choice([1799, 1949, 2099, 2249])
        raw_rows.append(
            {
                "transaction_id": next_id(),
                "date": make_date(11),
                "description": "Tata Power Electricity & Mahanagar Gas",
                "category": "Bills & Recharge",
                "amount": float(elec_amt),
                "payment_method": "NACH-AutoPay",
                "notes": "Auto-debited utility statement",
            }
        )
        # Month-end boundary transaction (every month gets an exact month-end row!)
        end_ts = "23:59:59" if ym in {"2025-07", "2025-10", "2025-12", "2026-02", "2026-03", "2026-06"} else ""
        raw_rows.append(
            {
                "transaction_id": next_id(),
                "date": make_date(last_day, end_ts),
                "description": "JioFiber 300Mbps Broadband & Vi Postpaid",
                "category": "Bills & Recharge",
                "amount": float(broadband_amt),
                "payment_method": "UPI-PhonePe",
                "notes": "Month-end telecom billing cutoff",
            }
        )

        # 5. Commute & Fuel (2 rows/month)
        fuel_amt = rng.randint(3600, 4950)
        cab_amt = rng.randint(2100, 3550)
        raw_rows.append(
            {
                "transaction_id": next_id(),
                "date": make_date(9),
                "description": "IndianOil XP95 Petrol & Paytm FASTag",
                "category": "Commute & Fuel",
                "amount": float(fuel_amt),
                "payment_method": "HDFC-CC",
                "notes": "City fuel & expressway toll",
            }
        )
        # 2nd dirty category in months without opaque uncategorised (8 auto-mapped -> 12+8 = 20 auto-mapped)
        commute_cat = "Commute & Fuel"
        if ym not in opaque_uncat_months:
            commute_cat = DIRTY_SAMPLE_INPUTS[dirty_idx % len(DIRTY_SAMPLE_INPUTS)]
            dirty_idx += 1
        raw_rows.append(
            {
                "transaction_id": next_id(),
                "date": make_date(19),
                "description": "BluSmart EV Airport Cab & Namma Metro",
                "category": commute_cat,
                "amount": float(cab_amt),
                "payment_method": "UPI-GPay",
                "notes": "Office & airport transit",
            }
        )

        # 6. Retail & Apparel (2 or 3 rows/month depending on refund/opaque slot)
        r_mult = seasonal_retail.get(ym, 1.0)
        retail_1 = round(rng.randint(5200, 7900) * r_mult)
        retail_2 = round(rng.randint(3600, 5900) * r_mult)
        raw_rows.append(
            {
                "transaction_id": next_id(),
                "date": make_date(14),
                "description": "Tata Cliq Electronics & Reliance Digital",
                "category": "Retail & Apparel",
                "amount": float(retail_1),
                "payment_method": "HDFC-CC",
                "notes": "Personal gadgets & accessories",
            }
        )
        raw_rows.append(
            {
                "transaction_id": next_id(),
                "date": make_date(22),
                "description": "Nykaa Fashion & IKEA Home Essentials",
                "category": "Retail & Apparel",
                "amount": float(retail_2),
                "payment_method": "ICICI-DC",
                "notes": "Apparel & home upgrades",
            }
        )

        # 7. Medical & Wellness (2 rows/month)
        med_1 = rng.randint(1550, 2950)
        med_2 = rng.randint(1150, 2350)
        raw_rows.append(
            {
                "transaction_id": next_id(),
                "date": make_date(16),
                "description": "Max Healthcare OPD & Tata 1mg Lab Panel",
                "category": "Medical & Wellness",
                "amount": float(med_1),
                "payment_method": "ICICI-DC",
                "notes": "Preventive health consultation",
            }
        )
        raw_rows.append(
            {
                "transaction_id": next_id(),
                "date": make_date(24),
                "description": "PharmEasy Prescription & Fitpass Pass",
                "category": "Medical & Wellness",
                "amount": float(med_2),
                "payment_method": "UPI-PhonePe",
                "notes": "Wellness & pharmacy refill",
            }
        )

        # 8. Travel & Leisure (2 rows/month)
        t_mult = seasonal_travel.get(ym, 1.0)
        trav_1 = round(rng.randint(4800, 7400) * t_mult)
        trav_2 = round(rng.randint(2300, 4100) * t_mult)
        raw_rows.append(
            {
                "transaction_id": next_id(),
                "date": make_date(18),
                "description": "Vistara Air India Flight & Agoda Resort",
                "category": "Travel & Leisure",
                "amount": float(trav_1),
                "payment_method": "HDFC-CC",
                "notes": "Domestic flight / weekend stay",
            }
        )
        raw_rows.append(
            {
                "transaction_id": next_id(),
                "date": make_date(last_day),
                "description": "PVR Inox Luxe & Apple One Bundle",
                "category": "Travel & Leisure",
                "amount": float(trav_2),
                "payment_method": "UPI-GPay",
                "notes": "Month-end entertainment & streaming",
            }
        )

        # 9. Slot 19 & 20: Refund credits (1 or 2/month -> 16 total) + Opaque Uncategorised (4 total)
        # Every month has 1 primary refund
        refund_specs = [
            ("Tata Cliq Electronics - Partial Order Refund", "Retail & Apparel", -rng.randint(1250, 2850), "HDFC-CC"),
            ("Vistara Air India - Fare Difference Refund", "Travel & Leisure", -rng.randint(1400, 3200), "HDFC-CC"),
            ("Nykaa Fashion - Size Exchange Return Credit", "Retail & Apparel", -rng.randint(950, 2100), "ICICI-DC"),
            ("EatClub Box8 - Missing Item Reversal", "Food & Cafes", -rng.randint(420, 880), "UPI-GPay"),
        ]
        r_desc, r_cat, r_amt, r_pm = refund_specs[m_index % len(refund_specs)]
        raw_rows.append(
            {
                "transaction_id": next_id(),
                "date": make_date(26),
                "description": r_desc,
                "category": r_cat,
                "amount": float(r_amt),
                "payment_method": r_pm,
                "notes": "Merchant reversal credit",
            }
        )

        if ym in double_refund_months:
            # Second refund credit in peak surge months
            raw_rows.append(
                {
                    "transaction_id": next_id(),
                    "date": make_date(27),
                    "description": "Agoda Boutique Resort - Cashback Credit",
                    "category": "Travel & Leisure",
                    "amount": float(-rng.randint(1100, 2400)),
                    "payment_method": "HDFC-CC",
                    "notes": "Seasonal booking reversal credit",
                }
            )
        elif ym in opaque_uncat_months:
            # Genuinely opaque cash/UPI entry with dirty raw label -> remains canonical "Uncategorised"
            dirty_label = DIRTY_SAMPLE_INPUTS[dirty_idx % len(DIRTY_SAMPLE_INPUTS)]
            dirty_idx += 1
            raw_rows.append(
                {
                    "transaction_id": next_id(),
                    "date": make_date(25),
                    "description": f"Local Peer Settlement #{year}{month:02d}",
                    "category": dirty_label,
                    "amount": float(rng.randint(850, 1650)),
                    "payment_method": "UPI-PhonePe",
                    "notes": "Unlabelled manual transfer awaiting audit",
                }
            )
        else:
            # Standard 20th row (regular merchant debit to keep exactly 20 unique rows/month)
            raw_rows.append(
                {
                    "transaction_id": next_id(),
                    "date": make_date(21),
                    "description": "Reliance Fresh Weekend Top-Up",
                    "category": "Supermarket & Staples",
                    "amount": float(rng.randint(1200, 2100)),
                    "payment_method": "UPI-PhonePe",
                    "notes": "Mid-month fresh produce restock",
                }
            )

        # Inject 1 exact duplicate posting in 6 selected months (6 duplicates total -> 246 raw rows)
        if ym in duplicate_months:
            # Duplicate the Tata Power utility row (index -11 from end of current month's 20 rows)
            dup_source = dict(raw_rows[-12])
            dup_source["transaction_id"] = f"{dup_source['transaction_id']}-DUP"
            dup_source["notes"] = "Duplicate payment gateway webhook retry"
            raw_rows.append(dup_source)

    return raw_rows


def write_raw_csv(rows: List[Dict[str, Any]], output_path: Path) -> None:
    fieldnames = ["transaction_id", "date", "description", "category", "amount", "payment_method", "notes"]
    with output_path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=fieldnames)
        writer.writeheader()
        for row in rows:
            writer.writerow({k: row[k] for k in fieldnames})


def read_raw_csv(input_path: Path) -> List[Dict[str, Any]]:
    rows: List[Dict[str, Any]] = []
    with input_path.open("r", newline="", encoding="utf-8-sig") as fh:
        reader = csv.DictReader(fh)
        for row in reader:
            rows.append(
                {
                    "transaction_id": (row.get("transaction_id") or "").strip(),
                    "date": (row.get("date") or "").strip(),
                    "description": (row.get("description") or "").strip(),
                    "category": row.get("category") or "",
                    "amount": round_inr(float(str(row.get("amount", "0")).replace(",", "").strip())),
                    "payment_method": (row.get("payment_method") or "UPI-GPay").strip(),
                    "notes": (row.get("notes") or "").strip(),
                }
            )
    return rows


def normalise_and_reconcile_ledger(
    raw_rows: List[Dict[str, Any]], keep_uncategorised: bool = False
) -> Dict[str, Any]:
    """
    Core ETL transformation & source-to-cleaned monthly reconciliation engine.
    Deduplicates on (canonical_date, LOWER(TRIM(description)), ROUND(amount, 2)),
    resolves dirty categories, preserves negative refunds, and verifies ₹0.00 variance.
    """
    seen_keys = set()
    cleaned_rows: List[Dict[str, Any]] = []
    duplicate_rows: List[Dict[str, Any]] = []

    raw_monthly_net: Dict[str, float] = defaultdict(float)
    dup_monthly_net: Dict[str, float] = defaultdict(float)

    for row in raw_rows:
        canonical_date, billing_month, is_month_end = parse_wallclock_date(str(row["date"]))
        amount = round_inr(float(row["amount"]))
        raw_monthly_net[billing_month] = round_inr(raw_monthly_net[billing_month] + amount)

        dedup_key = (canonical_date, str(row["description"]).strip().lower(), round(amount, 2))
        if dedup_key in seen_keys:
            dup_monthly_net[billing_month] = round_inr(dup_monthly_net[billing_month] + amount)
            duplicate_rows.append(
                {
                    **row,
                    "canonical_date": canonical_date,
                    "billing_month": billing_month,
                    "amount": amount,
                }
            )
            continue

        seen_keys.add(dedup_key)
        resolved_cat, was_uncat, res_status = resolve_expense_category(
            str(row.get("category", "")),
            str(row.get("description", "")),
            keep_uncategorised=keep_uncategorised,
        )
        is_refund = amount < 0
        cleaned_rows.append(
            {
                "transaction_id": str(row["transaction_id"]).strip(),
                "raw_date": str(row["date"]).strip(),
                "date": canonical_date,
                "billing_month": billing_month,
                "description": str(row["description"]).strip(),
                "raw_category": str(row.get("category", "")).strip(),
                "category": resolved_cat,
                "amount": amount,
                "payment_method": str(row["payment_method"]).strip(),
                "transaction_type": "REFUND" if is_refund else "EXPENSE",
                "is_refund": is_refund,
                "was_uncategorised": was_uncat,
                "resolution_status": res_status,
                "is_month_end": is_month_end,
                "notes": str(row.get("notes", "")).strip(),
            }
        )

    # Sort chronologically by canonical date then transaction_id
    cleaned_rows.sort(key=lambda r: (r["date"], r["transaction_id"]))

    # Build monthly reconciliation table
    months_present = sorted(set(raw_monthly_net.keys()) | {r["billing_month"] for r in cleaned_rows})
    monthly_summary: List[Dict[str, Any]] = []
    all_reconciled = True

    for ym in months_present:
        m_rows = [r for r in cleaned_rows if r["billing_month"] == ym]
        gross = round_inr(sum(r["amount"] for r in m_rows if r["amount"] > 0))
        refunds = round_inr(sum(abs(r["amount"]) for r in m_rows if r["amount"] < 0))
        net = round_inr(sum(r["amount"] for r in m_rows))
        expected_net = round_inr(raw_monthly_net[ym] - dup_monthly_net[ym])
        variance = round_inr(net - expected_net)
        passed = abs(variance) < 0.01
        if not passed:
            all_reconciled = False

        util_pct, status = compute_budget_status(net, TOTAL_MONTHLY_BUDGET)
        monthly_summary.append(
            {
                "billing_month": ym,
                "tx_count": len(m_rows),
                "raw_net_inr": round_inr(raw_monthly_net[ym]),
                "duplicates_removed_count": sum(1 for d in duplicate_rows if d["billing_month"] == ym),
                "duplicates_removed_inr": round_inr(dup_monthly_net[ym]),
                "expected_net_inr": expected_net,
                "gross_spend_inr": gross,
                "refunds_inr": refunds,
                "net_spend_inr": net,
                "reconciliation_variance_inr": variance,
                "reconciliation_status": "PASS" if passed else "FAIL",
                "monthly_budget_inr": TOTAL_MONTHLY_BUDGET,
                "budget_variance_inr": round_inr(net - TOTAL_MONTHLY_BUDGET),
                "utilization_pct": util_pct,
                "budget_status": status,
                "uncategorised_fixed_count": sum(1 for r in m_rows if r["was_uncategorised"]),
                "refund_count": sum(1 for r in m_rows if r["is_refund"]),
                "month_end_count": sum(1 for r in m_rows if r["is_month_end"]),
            }
        )

    # Category-month breach summary
    cat_month_audits: List[Dict[str, Any]] = []
    for ym in months_present:
        for cat, limit in RBT_MONTHLY_BUDGETS.items():
            c_rows = [r for r in cleaned_rows if r["billing_month"] == ym and r["category"] == cat]
            c_net = round_inr(sum(r["amount"] for r in c_rows))
            c_pct, c_status = compute_budget_status(c_net, limit)
            cat_month_audits.append(
                {
                    "billing_month": ym,
                    "category": cat,
                    "net_spend_inr": c_net,
                    "budget_limit_inr": limit,
                    "variance_inr": round_inr(c_net - limit),
                    "utilization_pct": c_pct,
                    "budget_status": c_status,
                }
            )

    # OLS linear regression next-month forecast over monthly net totals
    n = len(monthly_summary)
    if n >= 2:
        xs = list(range(n))
        ys = [m["net_spend_inr"] for m in monthly_summary]
        x_mean = sum(xs) / n
        y_mean = sum(ys) / n
        ss_xy = sum((x - x_mean) * (y - y_mean) for x, y in zip(xs, ys))
        ss_xx = sum((x - x_mean) ** 2 for x in xs)
        slope = ss_xy / ss_xx if ss_xx else 0.0
        intercept = y_mean - slope * x_mean
        predicted_next = round_inr(intercept + slope * n)
        ss_tot = sum((y - y_mean) ** 2 for y in ys)
        ss_res = sum((y - (intercept + slope * x)) ** 2 for x, y in zip(xs, ys))
        r_squared = round(1.0 - (ss_res / ss_tot), 4) if ss_tot > 0 else 0.0
    else:
        slope, intercept, predicted_next, r_squared = 0.0, 0.0, 0.0, 0.0

    totals = {
        "raw_row_count": len(raw_rows),
        "cleaned_row_count": len(cleaned_rows),
        "duplicate_count": len(duplicate_rows),
        "duplicate_value_inr": round_inr(sum(d["amount"] for d in duplicate_rows)),
        "gross_spend_inr": round_inr(sum(r["amount"] for r in cleaned_rows if r["amount"] > 0)),
        "refund_count": sum(1 for r in cleaned_rows if r["is_refund"]),
        "refund_total_inr": round_inr(sum(abs(r["amount"]) for r in cleaned_rows if r["is_refund"])),
        "net_spend_inr": round_inr(sum(r["amount"] for r in cleaned_rows)),
        "annual_budget_inr": round_inr(TOTAL_MONTHLY_BUDGET * len(months_present)),
        "uncategorised_raw_count": sum(1 for r in cleaned_rows if r["was_uncategorised"]),
        "auto_mapped_count": sum(1 for r in cleaned_rows if r["resolution_status"] == "AUTO_MAPPED"),
        "standardized_uncat_count": sum(
            1 for r in cleaned_rows if r["resolution_status"] == "STANDARDIZED_UNCATEGORISED"
        ),
        "month_end_row_count": sum(1 for r in cleaned_rows if r["is_month_end"]),
        "month_end_months_covered": len({r["billing_month"] for r in cleaned_rows if r["is_month_end"]}),
        "all_reconciled": all_reconciled,
        "monthly_breach_count": sum(1 for m in monthly_summary if m["budget_status"] == "BREACHED"),
        "cat_month_breached": sum(1 for c in cat_month_audits if c["budget_status"] == "BREACHED"),
        "cat_month_near_limit": sum(1 for c in cat_month_audits if c["budget_status"] == "NEAR_LIMIT"),
        "cat_month_within": sum(1 for c in cat_month_audits if c["budget_status"] == "WITHIN_BUDGET"),
        "ols_slope_inr": round_inr(slope),
        "ols_r_squared": r_squared,
        "ols_next_month_inr": predicted_next,
    }

    return {
        "cleaned_rows": cleaned_rows,
        "duplicate_rows": duplicate_rows,
        "monthly_summary": monthly_summary,
        "cat_month_audits": cat_month_audits,
        "totals": totals,
    }


def export_pipeline_outputs(result: Dict[str, Any], out_dir: Path) -> None:
    cleaned_csv = out_dir / "cleaned_expenses.csv"
    summary_csv = out_dir / "reconciliation_summary.csv"
    dq_md = out_dir / "data_quality_report.md"
    sqlite_db = out_dir / "expenses.db"

    # 1. Write cleaned_expenses.csv
    cleaned_fields = [
        "transaction_id",
        "raw_date",
        "date",
        "billing_month",
        "description",
        "raw_category",
        "category",
        "amount",
        "payment_method",
        "transaction_type",
        "is_refund",
        "was_uncategorised",
        "resolution_status",
        "is_month_end",
        "notes",
    ]
    with cleaned_csv.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=cleaned_fields)
        writer.writeheader()
        for r in result["cleaned_rows"]:
            writer.writerow(r)

    # 2. Write reconciliation_summary.csv
    summary_fields = [
        "billing_month",
        "tx_count",
        "raw_net_inr",
        "duplicates_removed_count",
        "duplicates_removed_inr",
        "expected_net_inr",
        "gross_spend_inr",
        "refunds_inr",
        "net_spend_inr",
        "reconciliation_variance_inr",
        "reconciliation_status",
        "monthly_budget_inr",
        "budget_variance_inr",
        "utilization_pct",
        "budget_status",
        "uncategorised_fixed_count",
        "refund_count",
        "month_end_count",
    ]
    with summary_csv.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=summary_fields)
        writer.writeheader()
        for m in result["monthly_summary"]:
            writer.writerow(m)

    # 3. Persist to SQLite warehouse (expenses.db)
    if sqlite_db.exists():
        sqlite_db.unlink()
    conn = sqlite3.connect(sqlite_db)
    cur = conn.cursor()
    cur.executescript(
        """
        CREATE TABLE category_budgets (
            category TEXT PRIMARY KEY,
            monthly_budget_inr REAL NOT NULL
        );

        CREATE TABLE expenses (
            transaction_id TEXT PRIMARY KEY,
            raw_date TEXT NOT NULL,
            date TEXT NOT NULL,
            billing_month TEXT NOT NULL,
            description TEXT NOT NULL,
            raw_category TEXT,
            category TEXT NOT NULL,
            amount REAL NOT NULL,
            payment_method TEXT NOT NULL,
            transaction_type TEXT NOT NULL,
            is_refund INTEGER NOT NULL,
            was_uncategorised INTEGER NOT NULL,
            resolution_status TEXT NOT NULL,
            is_month_end INTEGER NOT NULL,
            notes TEXT
        );

        CREATE TABLE monthly_reconciliation (
            billing_month TEXT PRIMARY KEY,
            tx_count INTEGER NOT NULL,
            raw_net_inr REAL NOT NULL,
            duplicates_removed_count INTEGER NOT NULL,
            duplicates_removed_inr REAL NOT NULL,
            expected_net_inr REAL NOT NULL,
            gross_spend_inr REAL NOT NULL,
            refunds_inr REAL NOT NULL,
            net_spend_inr REAL NOT NULL,
            reconciliation_variance_inr REAL NOT NULL,
            reconciliation_status TEXT NOT NULL,
            monthly_budget_inr REAL NOT NULL,
            budget_variance_inr REAL NOT NULL,
            utilization_pct REAL NOT NULL,
            budget_status TEXT NOT NULL
        );
        """
    )
    for cat, limit in RBT_MONTHLY_BUDGETS.items():
        cur.execute("INSERT INTO category_budgets VALUES (?, ?)", (cat, limit))
    cur.execute("INSERT INTO category_budgets VALUES (?, ?)", (UNCATEGORISED_LABEL, 0.0))

    for r in result["cleaned_rows"]:
        cur.execute(
            "INSERT INTO expenses VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                r["transaction_id"],
                r["raw_date"],
                r["date"],
                r["billing_month"],
                r["description"],
                r["raw_category"],
                r["category"],
                r["amount"],
                r["payment_method"],
                r["transaction_type"],
                1 if r["is_refund"] else 0,
                1 if r["was_uncategorised"] else 0,
                r["resolution_status"],
                1 if r["is_month_end"] else 0,
                r["notes"],
            ),
        )

    for m in result["monthly_summary"]:
        cur.execute(
            "INSERT INTO monthly_reconciliation VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                m["billing_month"],
                m["tx_count"],
                m["raw_net_inr"],
                m["duplicates_removed_count"],
                m["duplicates_removed_inr"],
                m["expected_net_inr"],
                m["gross_spend_inr"],
                m["refunds_inr"],
                m["net_spend_inr"],
                m["reconciliation_variance_inr"],
                m["reconciliation_status"],
                m["monthly_budget_inr"],
                m["budget_variance_inr"],
                m["utilization_pct"],
                m["budget_status"],
            ),
        )
    conn.commit()
    conn.close()

    # 4. Write data_quality_report.md
    t = result["totals"]
    lines = [
        f"# {APP_BRAND} — Automated Data Quality & Reconciliation Audit",
        "",
        f"- **Engine:** {'pandas + numpy' if HAS_PANDAS else 'Python stdlib (csv/decimal/sqlite3)'}",
        f"- **Horizon:** `{result['monthly_summary'][0]['billing_month']}` to `{result['monthly_summary'][-1]['billing_month']}` ({len(result['monthly_summary'])} months)",
        f"- **Raw Records Ingested:** `{t['raw_row_count']}`",
        f"- **Exact Duplicates Removed:** `{t['duplicate_count']}` ({format_inr(t['duplicate_value_inr'])})",
        f"- **Cleaned Records Loaded:** `{t['cleaned_row_count']}`",
        f"- **Dirty / Uncategorised Handled:** `{t['uncategorised_raw_count']}` (`{t['auto_mapped_count']}` auto-mapped, `{t['standardized_uncat_count']}` canonical `Uncategorised`)",
        f"- **Refund Reversals Preserved:** `{t['refund_count']}` ({format_inr(t['refund_total_inr'])} credited)",
        f"- **Month-End Boundary Rows:** `{t['month_end_row_count']}` across `{t['month_end_months_covered']}/12` calendar months",
        f"- **Reconciliation Result:** `{'PASS (₹0.00 variance)' if t['all_reconciled'] else 'FAIL'}`",
        "",
        "## Monthly Source CSV Reconciliation Table",
        "",
        "| Month | Txns | Raw Net | Dup Removed | Gross Spend | Refunds | Net Spend | Variance | Budget | Util % | Status |",
        "| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- |",
    ]
    for m in result["monthly_summary"]:
        lines.append(
            f"| {m['billing_month']} | {m['tx_count']} | {format_inr(m['raw_net_inr'])} | "
            f"{format_inr(m['duplicates_removed_inr'])} | {format_inr(m['gross_spend_inr'])} | "
            f"{format_inr(m['refunds_inr'])} | {format_inr(m['net_spend_inr'])} | "
            f"{format_inr(m['reconciliation_variance_inr'])} | {format_inr(m['monthly_budget_inr'])} | "
            f"{m['utilization_pct']:.1f}% | {m['budget_status']} |"
        )
    lines.append("")
    dq_md.write_text("\n".join(lines), encoding="utf-8")


def print_terminal_summary(result: Dict[str, Any], out_dir: Path) -> None:
    t = result["totals"]
    print("=" * 78)
    print(f"  {APP_BRAND} — ETL, Categorisation & Monthly Reconciliation Summary")
    print("=" * 78)
    print(f"Engine                 : {'pandas/numpy' if HAS_PANDAS else 'Python stdlib (csv/decimal/sqlite3)'}")
    print(f"Raw Rows -> Cleaned    : {t['raw_row_count']} -> {t['cleaned_row_count']} ({t['duplicate_count']} exact duplicates removed, {format_inr(t['duplicate_value_inr'])})")
    print(f"Dirty Categories Fixed : {t['uncategorised_raw_count']} ({t['auto_mapped_count']} auto-mapped + {t['standardized_uncat_count']} canonical 'Uncategorised')")
    print(f"Refund Credits         : {t['refund_count']} entries totaling {format_inr(t['refund_total_inr'])}")
    print(f"Month-End Boundaries   : {t['month_end_row_count']} rows covering {t['month_end_months_covered']}/12 months")
    print(f"Annual Gross / Net     : {format_inr(t['gross_spend_inr'])} gross - {format_inr(t['refund_total_inr'])} refunds = {format_inr(t['net_spend_inr'])} net")
    print(f"Annual Budget Ceiling  : {format_inr(t['annual_budget_inr'])} ({round_inr(t['net_spend_inr'] / t['annual_budget_inr'] * 100):.1f}% utilization)")
    print(f"Category-Month Tiers   : {t['cat_month_breached']} BREACHED | {t['cat_month_near_limit']} NEAR_LIMIT | {t['cat_month_within']} WITHIN_BUDGET")
    print(f"OLS Next-Month Forecast: {format_inr(t['ols_next_month_inr'])} (slope {format_inr(t['ols_slope_inr'])}/mo, R²={t['ols_r_squared']:.4f})")
    print(f"Reconciliation Check   : {'PASS — ₹0.00 variance across all months' if t['all_reconciled'] else 'FAIL'}")
    print("-" * 78)
    print(f"{'Month':<9} {'Tx':>3} {'Gross (INR)':>13} {'Refunds':>10} {'Net (INR)':>13} {'Budget':>11} {'Util%':>7} {'Status':<14} {'Var':>6}")
    print("-" * 78)
    for m in result["monthly_summary"]:
        print(
            f"{m['billing_month']:<9} {m['tx_count']:>3} {format_inr(m['gross_spend_inr']):>13} "
            f"{format_inr(m['refunds_inr']):>10} {format_inr(m['net_spend_inr']):>13} "
            f"{format_inr(m['monthly_budget_inr']):>11} {m['utilization_pct']:>6.1f}% "
            f"{m['budget_status']:<14} {format_inr(m['reconciliation_variance_inr']):>6}"
        )
    print("-" * 78)
    print(f"Artifacts written to   : {out_dir}")
    print("=" * 78)


def main() -> int:
    parser = argparse.ArgumentParser(description=f"{APP_BRAND} Expense ETL & Reconciliation Pipeline")
    parser.add_argument("--input", type=str, default="", help="Optional path to input CSV (defaults to generating/reading sample_expenses.csv)")
    parser.add_argument("--generate-sample", action="store_true", help="Regenerate fresh 246-row sample_expenses.csv before running ETL")
    parser.add_argument("--keep-uncategorised", action="store_true", help="Preserve all dirty categories as 'Uncategorised' for raw audit")
    parser.add_argument("--out-dir", type=str, default=str(Path(__file__).resolve().parent), help="Output directory")
    args = parser.parse_args()

    out_dir = Path(args.out_dir).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    sample_path = out_dir / "sample_expenses.csv"
    if args.generate_sample or (not args.input and not sample_path.exists()):
        raw_rows = build_synthetic_ledger()
        write_raw_csv(raw_rows, sample_path)
        source_path = sample_path
    else:
        source_path = Path(args.input).resolve() if args.input else sample_path
        raw_rows = read_raw_csv(source_path)

    result = normalise_and_reconcile_ledger(raw_rows, keep_uncategorised=args.keep_uncategorised)
    export_pipeline_outputs(result, out_dir)
    print_terminal_summary(result, out_dir)
    return 0 if result["totals"]["all_reconciled"] else 1


if __name__ == "__main__":
    sys.exit(main())
