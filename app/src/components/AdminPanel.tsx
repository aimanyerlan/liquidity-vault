import { useEffect, useState } from "react";
import * as admin from "../lib/admin";
import { formatAmount, parseAmount } from "../lib/amount";
import { TOKEN_SYMBOL } from "../config";
import type { VaultView } from "../lib/vault";
import type { BrowserWallet } from "../lib/wallet";

type Run = (okText: string, send: () => Promise<string>) => Promise<boolean>;

interface Props {
  wallet: BrowserWallet;
  vault: VaultView;
  busy: boolean;
  run: Run;
}

export function AdminPanel({ wallet, vault, busy, run }: Props) {
  const [bal, setBal] = useState<{ a: bigint; b: bigint } | null>(null);
  const [swapText, setSwapText] = useState("");
  const [posText, setPosText] = useState("");

  // Балансы меняются после каждого действия: перечитываем, когда меняется состояние vault
  useEffect(() => {
    admin.vaultBalances().then(setBal).catch(() => setBal(null));
  }, [vault.totalTokens, vault.totalShares, vault.inMarket, vault.positionOpen, vault.pairSet]);

  const parse = (text: string): bigint | null => {
    try {
      const v = parseAmount(text, vault.decimals);
      return v > 0n ? v : null;
    } catch {
      return null;
    }
  };
  const swapAmount = parse(swapText);
  const posAmount = parse(posText);
  const a = bal?.a ?? 0n;
  const b = bal?.b ?? 0n;
  const fmt = (raw: bigint) => formatAmount(raw, vault.decimals);

  return (
    <div className="admin">
      <p className="muted small">
        В vault: {TOKEN_SYMBOL} {bal ? fmt(a) : "…"} · TOKEN_B {bal ? fmt(b) : "…"} · Позиция:{" "}
        {vault.positionOpen ? "открыта" : "нет"}
      </p>

      {!vault.pairSet && (
        <div className="action">
          <h3>Пара TOKEN_B</h3>
          <p className="hint">Делается один раз: заводит второй токен пары в vault.</p>
          <button disabled={busy} onClick={() => run("Пара TOKEN_B задана.", () => admin.addPair(wallet))}>
            Задать пару
          </button>
        </div>
      )}

      <div className="action">
        <h3>Обмен {TOKEN_SYMBOL} → TOKEN_B</h3>
        <div className="row">
          <input
            inputMode="decimal"
            placeholder={`0 ${TOKEN_SYMBOL}`}
            value={swapText}
            onChange={(e) => setSwapText(e.target.value)}
            disabled={busy || !vault.pairSet}
            aria-label="Сумма обмена"
          />
          <button className="ghost" disabled={busy || !vault.pairSet} onClick={() => setSwapText(fmt(a))}>
            Макс
          </button>
        </div>
        <p className="hint">
          {swapAmount && swapAmount > a ? <span className="bad">В vault только {fmt(a)} {TOKEN_SYMBOL}</span> : "Минимум на выходе: 5% (как в README)."}
        </p>
        <button
          disabled={busy || !vault.pairSet || !swapAmount || swapAmount > a}
          onClick={() =>
            run(`Обмен ${fmt(swapAmount!)} ${TOKEN_SYMBOL} → TOKEN_B выполнен.`, () => admin.swapAToB(wallet, swapAmount!))
          }
        >
          Обменять
        </button>
      </div>

      <div className="action">
        <h3>Вернуть всё в {TOKEN_SYMBOL}</h3>
        <p className="hint">
          Меняет весь TOKEN_B обратно и снимает режим «в рынке» одной транзакцией. Позиции при этом быть не должно.
        </p>
        <button
          disabled={busy || !vault.pairSet || vault.positionOpen || b === 0n}
          onClick={() => run("Vault вернулся в обычный режим.", () => admin.swapBackAndSync(wallet))}
        >
          Обменять B → A и sync_vault
        </button>
      </div>

      {!vault.positionOpen ? (
        <div className="action">
        <h3>Открыть позицию (0.9–1.1)</h3>
          <div className="row">
            <input
              inputMode="decimal"
              placeholder={`0 ${TOKEN_SYMBOL}`}
              value={posText}
              onChange={(e) => setPosText(e.target.value)}
              disabled={busy || !vault.pairSet}
              aria-label="Сумма в позицию"
            />
            <button className="ghost" disabled={busy || !vault.pairSet} onClick={() => setPosText(fmt(a))}>
              Макс
            </button>
          </div>
          <p className="hint">
            {posAmount && posAmount > a ? <span className="bad">В vault только {fmt(a)} {TOKEN_SYMBOL}</span> : "Второй токен возьмётся из vault сам."}
          </p>
          <button
            disabled={busy || !vault.pairSet || !posAmount || posAmount > a}
            onClick={() =>
              run("Позиция открыта.", () => admin.openPosition(wallet, posAmount!))
            }
          >
            Открыть позицию
          </button>
        </div>
      ) : (
        <div className="action">
          <h3>Позиция открыта</h3>
          <div className="actions">
            <button disabled={busy} onClick={() => run("Комиссии собраны в vault.", () => admin.collectFees(wallet))}>
              Собрать комиссии
            </button>
            <button disabled={busy} onClick={() => run("Позиция закрыта, всё вернулось в vault.", () => admin.closePosition(wallet))}>
              Закрыть позицию
            </button>
          </div>
        </div>
      )}

      <div className="action">
        <h3>sync_vault</h3>
        <p className="hint">Только если в vault нет TOKEN_B и позиции. Обычно не нужна: кнопка выше делает то же самое.</p>
        <button
          className="ghost"
          disabled={busy || vault.positionOpen}
          onClick={() => run("sync_vault выполнен.", () => admin.syncVault(wallet))}
        >
          sync_vault
        </button>
      </div>
    </div>
  );
}