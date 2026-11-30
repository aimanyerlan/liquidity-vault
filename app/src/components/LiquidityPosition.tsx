import { useEffect, useState } from "react";
import { Layers3, Activity, CheckCircle2 } from "lucide-react";
import { loadPoolPrice, loadPositionRange } from "../lib/admin";
import { EXPLORER, POOL_ID } from "../config";
import type { VaultView } from "../lib/vault";
import { PriceRange } from "./PriceRange";

interface Props {
  vault: VaultView;
}

export function LiquidityPosition({ vault }: Props) {
  const [price, setPrice] = useState<number | null>(null);
  const [priceError, setPriceError] = useState(false);

  const [range, setRange] = useState<{
    lower: number;
    upper: number;
    current: number;
  } | null>(null);

  const [rangeError, setRangeError] = useState(false);

  useEffect(() => {
    let cancelled = false;

    setPrice(null);
    setPriceError(false);
    setRange(null);
    setRangeError(false);

    async function refreshData() {
      if (!vault.pairSet) return;

      try {
        if (vault.positionOpen) {
          const data = await loadPositionRange();

          if (!cancelled) {
            setRange(data);
            setPrice(data.current);
          }
        } else {
          const value = await loadPoolPrice();

          if (!cancelled) {
            setPrice(value);
          }
        }
      } catch (error) {
        console.error("CLMM data error:", error);

        if (!cancelled) {
          setPriceError(true);
          setRangeError(vault.positionOpen);
        }
      }
    }

    refreshData();

    return () => {
      cancelled = true;
    };
  }, [vault.pairSet, vault.positionOpen]);

  return (
    <section className="card liquidity-card">
      <div className="section-heading">
        <div>
          <p className="eyebrow">RAYDIUM CLMM</p>
          <h2>Liquidity Position</h2>
        </div>

        <div className="section-icon">
          <Layers3 size={24} />
        </div>
      </div>

      <div className="liquidity-grid">
        <div className="liquidity-stat">
          <Activity size={20} />
          <span>Vault mode</span>
          <strong>
            {vault.inMarket ? "In Market" : "Idle"}
          </strong>
        </div>

        <div className="liquidity-stat">
          <CheckCircle2 size={20} />
          <span>Token pair</span>
          <strong>
            {vault.pairSet ? "Configured" : "Not configured"}
          </strong>
        </div>

        <div className="liquidity-stat">
          <Layers3 size={20} />
          <span>Position status</span>
          <strong>
            {vault.positionOpen ? "Open" : "Closed"}
          </strong>
        </div>
      </div>

      <div className="pool-price-card">
        <p className="eyebrow">POOL PRICE</p>

        <div className="pool-price">
          {price !== null ? price.toFixed(6) : "—"}
        </div>

        <p className="muted small">
          {priceError
            ? "Price data temporarily unavailable"
            : "Raydium CLMM · Pool price"}
        </p>

        <a
          href={EXPLORER("address", POOL_ID.toBase58())}
          target="_blank"
          rel="noreferrer"
        >
          View pool in Explorer ↗
        </a>
      </div>

      {vault.positionOpen && range && (
        <PriceRange {...range} />
      )}

      {vault.positionOpen && !range && (
        <p className="muted small">
          {rangeError
            ? "Position range temporarily unavailable"
            : "Loading position range…"}
        </p>
      )}

      <div className="position-notice">
        <span
          className={`position-dot ${
            vault.positionOpen ? "open" : ""
          }`}
        />

        <div>
          <strong>
            {vault.positionOpen
              ? "Liquidity position is open"
              : "No open liquidity position"}
          </strong>

          <p>
            {vault.positionOpen
              ? "The vault has an open Raydium CLMM position."
              : "There is currently no open CLMM position."}
          </p>
        </div>
      </div>
    </section>
  );
}