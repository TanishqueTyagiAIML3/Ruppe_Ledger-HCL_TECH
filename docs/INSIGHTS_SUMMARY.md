# Ruppes_Budget_Tracker — Executive Financial Insights & INR Recommendations

- **Project:** Ruppes_Budget_Tracker (Project No. 9 — Banking & Finance, INR ₹)
- **Author:** Tanishque Tyagi (`tanishque30@gmail.com`)
- **GitHub Repository:** [https://github.com/TanishqueTyagiAIML3/Ruppe_Ledger-HCL_TECH.git](https://github.com/TanishqueTyagiAIML3/Ruppe_Ledger-HCL_TECH.git)
- **Horizon:** `2025-07` to `2026-06` (240 Reconciled Transactions)

---

## 1. Category Spend Performance & Breach Frequency (`2025-07`–`2026-06`)

| Category | Txns | Gross Spend (INR) | Refunds (INR) | Net Spend (INR) | Spend Share % | Annual Ceiling (INR) | Breaches (of 12) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | :---: |
| **Home & Rent** | 24 | ₹3,61,200 | ₹0 | ₹3,61,200 | 33.0% | ₹3,60,000 | 6 / 12 |
| **Supermarket & Staples** | 41 | ₹1,77,829 | ₹0 | ₹1,77,829 | 16.2% | ₹1,80,000 | 6 / 12 |
| **Retail & Apparel** | 30 | ₹1,60,650 | ₹10,708 | ₹1,49,942 | 13.7% | ₹1,62,000 | 2 / 12 |
| **Travel & Leisure** | 31 | ₹1,35,102 | ₹13,644 | ₹1,21,458 | 11.1% | ₹1,32,000 | 4 / 12 |
| **Commute & Fuel** | 24 | ₹87,492 | ₹0 | ₹87,492 | 8.0% | ₹90,000 | 5 / 12 |
| **Food & Cafes** | 39 | ₹85,650 | ₹2,311 | ₹83,339 | 7.6% | ₹96,000 | 1 / 12 |
| **Bills & Recharge** | 24 | ₹62,685 | ₹0 | ₹62,685 | 5.7% | ₹66,000 | 2 / 12 |
| **Medical & Wellness** | 24 | ₹48,382 | ₹0 | ₹48,382 | 4.4% | ₹54,000 | 1 / 12 |
| **Uncategorised** *(Audit)* | 3 | ₹3,848 | ₹0 | ₹3,848 | 0.4% | ₹0 | Audit |
| **TOTAL** | **240** | **₹11,22,838** | **₹26,663** | **₹10,96,175** | **100.0%** | **₹11,40,000** | **27 / 96 slots** |

---

## 2. Top 5 Single-Month Overrun Events

| Rank | Month | Category | Net Spend (INR) | Monthly Ceiling (INR) | Overrun (INR) | Utilization % | Root Driver |
| :---: | :--- | :--- | ---: | ---: | ---: | ---: | :--- |
| 1 | **2025-10** | Retail & Apparel | ₹25,976 | ₹13,500 | +₹12,476 | 192.4% | Diwali festive gadget & apparel surge |
| 2 | **2025-12** | Travel & Leisure | ₹17,349 | ₹11,000 | +₹6,349 | 157.7% | Year-end holiday flight & boutique resort booking |
| 3 | **2026-03** | Retail & Apparel | ₹18,259 | ₹13,500 | +₹4,759 | 135.3% | FY-end electronics & IKEA home upgrades |
| 4 | **2026-03** | Travel & Leisure | ₹15,020 | ₹11,000 | +₹4,020 | 136.5% | Spring travel + month-end leisure billing |
| 5 | **2025-10** | Supermarket & Staples | ₹17,909 | ₹15,000 | +₹2,909 | 119.4% | Festive household pantry stocking |

---

## 3. Analytical Takeaways & Actionable INR Recommendations

1. **Create a ₹2,000/Month Seasonal Sinking Fund (`₹24,000/year`):** All 3 aggregate monthly breaches (`2025-10` +₹12,746, `2025-12` +₹4,090, `2026-03` +₹6,593; combined overrun `₹23,429`) stem from predictable Indian festival and holiday peaks. Funding a ₹2,000/month liquid reserve eliminates aggregate budget breaches completely.
2. **Re-Base `Home & Rent` Ceiling from ₹30,000 to ₹31,000:** Following the January 2026 lease escalation (`₹26,500` → `₹27,500` plus RWA maintenance), `Home & Rent` breached 6 consecutive months in H2 (`2026-01`–`2026-06`). Updating the fixed cap prevents structural alert fatigue while funding the ₹1,000 delta from underutilized `Food & Cafes` headroom (`₹12,661` unspent annually).
3. **Preserve Refund Tracking to Prevent Overstatement:** Merchant credits totaled **₹26,663** (`2.4%` of gross outflow), heavily concentrated in `Travel & Leisure` (`₹13,644`) and `Retail & Apparel` (`₹10,708`). Ignoring negative reversals would have falsely pushed annual utilization from `96.2%` to `98.5%` and triggered false breach alerts.
4. **Audit Uncategorised Peer Settlements Monthly:** Only 3 opaque UPI peer transfers (`₹3,848`, `0.4%` of net spend) remained `Uncategorised` after automated keyword resolution. Adding a 1-line UPI memo at payment time eliminates the residual `0.4%` leakage.
5. **Monitor OLS Forecast Trajectory (`₹92,781.48/month`):** While overall annual savings reached **₹43,825**, the positive OLS slope (`+₹220.55/month`) places the projected next cycle at `97.7%` (`NEAR_LIMIT`). Capping `Commute & Fuel` rideshare surges and `Supermarket & Staples` top-ups saves an estimated **₹3,200/month** (`₹38,400/year`).
