import { HashRouter, NavLink, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActionForm } from "./components/ActionForm";
import { EXPLORER, TOKEN_MINT, TOKEN_SYMBOL } from "./config";
import { formatAmount } from "./lib/amount";
import { describeError } from "./lib/errors";
import { previewShares, previewWithdraw } from "./lib/math";
import { AdminPanel } from "./components/AdminPanel";
import {
  createCard,
  deposit,
  loadUser,
  loadVault,
  vaultPda,
  withdraw,
  type UserView,
  type VaultView,
} from "./lib/vault";
import {
  connectInjected,
  devWallet,
  hasInjectedWallet,
  onInjectedEvent,
  type BrowserWallet,
} from "./lib/wallet";
import {
  LayoutDashboard,
  Wallet,
  ShieldCheck,
  History,
  Info,
  Layers3,
  RefreshCw,
} from "lucide-react";
import { LiquidityPosition } from "./components/LiquidityPosition";

const SHARE_DECIMALS = 6; // share_mint в контракте: mint::decimals = 6
const MIN_SOL = 0.005; // примерно на создание карточки и пары аккаунтов

type Status = { kind: "ok" | "error"; text: string; sig?: string } | null;

type TransactionRecord = {
  id: string;
  wallet: string;
  text: string;
  kind: "ok" | "error";
  sig?: string;
  date: string;
};

const short = (key: string) => `${key.slice(0, 4)}…${key.slice(-4)}`;

export default function App() {
  return <HashRouter><Dashboard /></HashRouter>;
}

function Dashboard() {
  const location = useLocation();
  const pageTitles: Record<string, string> = {
    "/overview": "Overview",
    "/account": "My Account",
    "/admin": "Admin Panel",
    "/transactions": "Transactions",
    "/about": "About & Team",
  };
  const pageTitle = pageTitles[location.pathname] ?? "Overview";
  useEffect(() => { window.scrollTo(0, 0); }, [location.pathname]);
  const [wallet, setWallet] = useState<BrowserWallet | null>(null);
  const [vault, setVault] = useState<VaultView | null | undefined>(undefined); // undefined = грузим
  const [user, setUser] = useState<UserView | null>(null);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>(null);
  const [transactions, setTransactions] =
    useState<TransactionRecord[]>([]);

  const walletTransactions = transactions.filter(
    (tx) => tx.wallet === wallet?.publicKey.toBase58()
  );
  // Текущий кошелёк для асинхронного кода: замыкание могло запомнить уже старый
  const walletRef = useRef<BrowserWallet | null>(null);
  walletRef.current = wallet;
  const requestId = useRef(0);
  // Пользователь сам нажал «Подключить» или «Отключить» — тихое автоподключение больше не вмешивается
  const userChoseWallet = useRef(false);

  const refresh = useCallback(async () => {
    const id = ++requestId.current;
    const w = walletRef.current;
    // Ответ устарел, если за это время начался новый запрос или сменился кошелёк:
    // иначе медленный ответ для кошелька A перезапишет данные кошелька B
    const stale = () => id !== requestId.current || walletRef.current !== w;
    try {
      const [v, u] = await Promise.all([loadVault(), w ? loadUser(w.publicKey) : null]);
      if (stale()) return;
      setVault(v);
      setUser(u);
      setLoadError("");
    } catch (e) {
      if (stale()) return;
      setLoadError(describeError(e));
    }
  }, []);

  // Сменился кошелёк — сразу убираем чужие балансы и грузим свои
  useEffect(() => {
    setUser(null);
    setLoadError("");
    refresh();
    const timer = setInterval(refresh, 60_000);
    return () => clearInterval(timer);
  }, [wallet, refresh]);

  // Phantom: тихое подключение, если сайт уже разрешён; смена аккаунта; отключение из кошелька.
  // Тестовый кошелёк события Phantom не трогают.
  useEffect(() => {
    if (!hasInjectedWallet()) return;
    const usingPhantom = () => walletRef.current?.kind === "injected";
    connectInjected(true)
      .then((w) => {
        if (!userChoseWallet.current) setWallet(w); // пользователь мог уже выбрать кошелёк или отключиться
      })
      .catch(() => {});
    const offAccount = onInjectedEvent("accountChanged", () => {
      if (!usingPhantom()) return;
      connectInjected(true)
        .then((w) => usingPhantom() && setWallet(w))
        .catch(() => usingPhantom() && setWallet(null));
    });
    const offDisconnect = onInjectedEvent("disconnect", () => usingPhantom() && setWallet(null));
    return () => {
      offAccount();
      offDisconnect();
    };
  }, []);

  async function connect(kind: "injected" | "dev") {
    userChoseWallet.current = true;
    setStatus(null);
    try {
      // import.meta.env.DEV = false в `yarn build` — код тестового кошелька туда не попадёт
      setWallet(import.meta.env.DEV && kind === "dev" ? devWallet() : await connectInjected());
    } catch (e) {
      setStatus({ kind: "error", text: describeError(e) });
    }
  }

  async function disconnect() {
    userChoseWallet.current = true;
    await wallet?.disconnect().catch(() => {});
    setWallet(null);
    setStatus(null);
  }

  /** Отправить транзакцию, показать результат и обновить данные. */
  async function run(okText: string, send: () => Promise<string>): Promise<boolean> {
    const operationWallet = walletRef.current?.publicKey.toBase58() ?? "";
    setBusy(true);
    setStatus(null);
    try {
      const sig = await send();
      setStatus({ kind: "ok", text: okText, sig });
      setTransactions((prev) => [
        {
          id: crypto.randomUUID(),
          wallet: operationWallet,
          text: okText,
          kind: "ok",
          sig,
          date: new Date().toISOString(),
        },
        ...prev,
      ]);
      return true;
    } catch (e) {
      console.error(e);
      setTransactions((prev) => [
        {
          id: crypto.randomUUID(),
          wallet: operationWallet,
          text: describeError(e),
          kind: "error",
          date: new Date().toISOString(),
        },
        ...prev,
      ]);
      setStatus({ kind: "error", text: describeError(e) });
      return false;
    } finally {
      setBusy(false);
      await refresh();
    }
  }

  const tokenFmt = (raw: bigint) => `${formatAmount(raw, vault?.decimals ?? 6)} ${TOKEN_SYMBOL}`;
  const shareFmt = (raw: bigint) => `${formatAmount(raw, SHARE_DECIMALS)} shares`;
  const sharePct =
    user && vault && vault.totalShares > 0n
      ? Number((user.shares * 10000n) / vault.totalShares) / 100
      : 0;

  const isAdmin = !!(vault && wallet && wallet.publicKey.equals(vault.admin));
  const [actionTab, setActionTab] = useState<"deposit" | "withdraw">("deposit");

  const pausedReason = vault?.inMarket
    ? "Деньги vault сейчас в рынке (swap или позиция Raydium). Внесение и вывод откроются после sync_vault."
    : undefined;

  return (
    <div className="shell">
      <aside className="sidebar">
        <NavLink className="brand" to="/overview"><span className="brand-mark">
  <Layers3 size={22} />
</span> Liquidity Vault</NavLink>
        <p className="nav-label">WORKSPACE</p>
        <nav aria-label="Main navigation">
          <NavLink to="/overview">
            <LayoutDashboard size={19} />
            <span>Overview</span>
          </NavLink>

          <NavLink to="/account">
            <Wallet size={19} />
            <span>My Account</span>
          </NavLink>

          {isAdmin && (
            <NavLink to="/admin">
              <ShieldCheck size={19} />
              <span>Admin Panel</span>
            </NavLink>
          )}

          <NavLink to="/transactions">
            <History size={19} />
            <span>Transactions</span>
          </NavLink>

          <NavLink to="/about">
            <Info size={19} />
            <span>About & Team</span>
          </NavLink>
        </nav>
        <div className="network"><span className="network-dot" /> Solana Devnet<br/><small>Только тестовые токены</small></div>
      </aside>
      <main className="page">
      <header>
        <div>
          <p className="eyebrow">LIQUIDITY MANAGEMENT</p>
          <h1>{pageTitle}</h1>
          <p className="muted">
            Учебный vault на Solana <span className="badge">devnet</span>
          </p>
        </div>
        <div className="wallet">
        <button
          className="ghost refresh-button"
          onClick={() => refresh()}
          disabled={busy}
          title="Refresh vault data"
        >
          <RefreshCw size={17} />
          Refresh
        </button>
          {wallet ? (
            <>
              <button className="ghost" title="Скопировать адрес" onClick={() => navigator.clipboard?.writeText(wallet.publicKey.toBase58())}>
                {wallet.name}: {short(wallet.publicKey.toBase58())}
              </button>
              <button className="ghost" onClick={disconnect}>
                Отключить
              </button>
            </>
          ) : (
            <>
              <button onClick={() => connect("injected")}>Подключить Phantom</button>
              {import.meta.env.DEV && (
                <button className="ghost" onClick={() => connect("dev")}>
                  Тестовый кошелёк
                </button>
              )}
            </>
          )}
        </div>
      </header>

      {status && (
        <div className={`status ${status.kind}`} role="status">
          {status.text}{" "}
          {status.sig && (
            <a href={EXPLORER("tx", status.sig)} target="_blank" rel="noreferrer">
              Транзакция в Explorer
            </a>
          )}
        </div>
      )}{loadError && (
        <div className="rpc-notice" role="alert">
          <Info size={22} />

          <div>
            <strong>Unable to load network data</strong>
            <p>{loadError}</p>
          </div>
        </div>
      )}
    
      <Routes>
      <Route path="/overview" element={<><section className="card" id="overview">
        <p className="eyebrow">PROTOCOL</p>
        <h2>Vault Overview</h2>
        {vault === undefined && (
          <p className="muted">
            {loadError
              ? "Vault data is temporarily unavailable."
              : "Loading vault data…"}
          </p>
        )}
        {vault === null && (
          <p>
            Vault для токена <code>{short(TOKEN_MINT.toBase58())}</code> ещё не создан. Админ: в корне проекта
            выполните <code>yarn setup-demo</code>.
          </p>
        )}
        {vault && (
          <>
            <dl className="stats">
              <div>
                <dt>Всего в vault</dt>
                <dd>{tokenFmt(vault.totalTokens)}</dd>
              </div>
              <div>
                <dt>Выпущено shares</dt>
                <dd>{shareFmt(vault.totalShares)}</dd>
              </div>
              <div>
                <dt>{vault.inMarket ? "Цена 1 share до выхода в рынок" : "Цена 1 share"}</dt>
                <dd>
                  {vault.totalShares === 0n
                    ? `1 ${TOKEN_SYMBOL}`
                    : tokenFmt(previewWithdraw(10n ** BigInt(SHARE_DECIMALS), vault.totalTokens, vault.totalShares))}
                </dd>
              </div>
              <div>
                <dt>Режим</dt>
                <dd>{vault.inMarket ? <span className="warn">Деньги в рынке</span> : "Обычный"}</dd>
              </div>
            </dl>
            <p className="muted small">
              Пара для Raydium: {vault.pairSet ? "задана" : "не задана"} · Позиция в пуле:{" "}
              {vault.positionOpen ? "открыта" : "нет"} · Админ:{" "}
              <a href={EXPLORER("address", vault.admin.toBase58())} target="_blank" rel="noreferrer">
                {short(vault.admin.toBase58())}
              </a>{" "}
              · Vault:{" "}
              <a href={EXPLORER("address", vaultPda.toBase58())} target="_blank" rel="noreferrer">
                {short(vaultPda.toBase58())}
              </a>
            </p>
          </>
        )}
        </section>{vault && <LiquidityPosition vault={vault}/>} </>} />

      <Route path="/admin" element={vault && wallet && wallet.publicKey.equals(vault.admin) ? (
        <section className="card" id="admin">
          <p className="eyebrow">MANAGEMENT</p>
          <h2>Admin Panel</h2>
          <AdminPanel wallet={wallet} vault={vault} busy={busy} run={run} />
        </section>
      ) : <section className="card"><h2>Admin Panel</h2><p className="muted">Administrator access required.</p></section>} />

      <Route path="/account" element={vault ? (
        <section className="card" id="account">
          <p className="eyebrow">PORTFOLIO</p>
          <h2>My Account</h2>
          {!wallet && <p className="muted">Подключите кошелёк, чтобы вносить и выводить токены.</p>}
          {wallet && !user && <p className="muted">Загружаем…</p>}
          {wallet && user && (
            <>
              <dl className="stats">
                <div>
                  <dt>SOL</dt>
                  <dd>{user.sol.toFixed(4)}</dd>
                </div>
                <div>
                  <dt>{TOKEN_SYMBOL} на кошельке</dt>
                  <dd>{tokenFmt(user.tokens)}</dd>
                </div>
                <div>
                  <dt>Мои shares</dt>
                  <dd>{shareFmt(user.shares)}</dd>
                </div>
                <div>
                  <dt>Моя доля</dt>
                  <dd>{sharePct.toFixed(2)}%</dd>
                </div>
                <div>
                  {/* total_tokens обновляется только на sync_vault — пока деньги в рынке, цифра старая */}
                  <dt>{vault.inMarket ? "Стоили до выхода в рынок" : "Они стоят сейчас"}</dt>
                  <dd>{tokenFmt(previewWithdraw(user.shares, vault.totalTokens, vault.totalShares))}</dd>
                </div>
              </dl>

              {(user.sol < MIN_SOL || user.tokens === 0n) && (
                <p className="note">
                  Нужны тестовые SOL и {TOKEN_SYMBOL}. Попросите админа выполнить в корне проекта:
                  <br />
                  <code>yarn faucet {wallet.publicKey.toBase58()}</code>
                </p>
              )}

              {!user.card ? (
                <div className="action">
                  <h3>Шаг 1. Карточка</h3>
                  <p className="hint">
                    Карточка — ваш личный аккаунт в vault (PDA). Без неё контракт не примет депозит. Создаётся один
                    раз, стоит ~0.001 SOL ренты.
                  </p>
                  <button
                    disabled={busy || user.sol < MIN_SOL}
                    onClick={() => run("Карточка создана.", () => createCard(wallet))}
                  >
                    {busy ? "Ждём подтверждения…" : "Создать карточку"}
                  </button>
                </div>
              ) : (
                <>
                  <p className="muted small">
                    Карточка: внесено {tokenFmt(user.card.deposited)}, shares по карточке {shareFmt(user.card.shares)}
                  </p>
                  {/* key: при смене кошелька формы создаются заново, введённые суммы не переносятся */}
                  <div className="action-tabs" role="group" aria-label="Операция">
                    <button type="button" className={actionTab === "deposit" ? "selected" : "ghost"} aria-pressed={actionTab === "deposit"} onClick={() => setActionTab("deposit")}>Внести</button>
                    <button type="button" className={actionTab === "withdraw" ? "selected" : "ghost"} aria-pressed={actionTab === "withdraw"} onClick={() => setActionTab("withdraw")}>Вывести</button>
                  </div>
                  <div className="actions single-action" key={wallet.publicKey.toBase58()}>
                    <div hidden={actionTab !== "deposit"}>
                    <ActionForm
                      title="Внести"
                      unit={TOKEN_SYMBOL}
                      decimals={vault.decimals}
                      max={user.tokens}
                      busy={busy}
                      blockedReason={pausedReason}
                      submitLabel="Внести"
                      previewOut={(a) => previewShares(a, vault.totalTokens, vault.totalShares)}
                      formatOut={shareFmt}
                      onSubmit={(a) => run(`Внесено ${tokenFmt(a)}.`, () => deposit(wallet, a))}
                    />
                    </div>
                    <div hidden={actionTab !== "withdraw"}>
                    <ActionForm
                      title="Вывести"
                      unit="shares"
                      decimals={SHARE_DECIMALS}
                      max={user.shares}
                      busy={busy}
                      blockedReason={pausedReason}
                      submitLabel="Вывести"
                      previewOut={(s) => previewWithdraw(s, vault.totalTokens, vault.totalShares)}
                      formatOut={tokenFmt}
                      onSubmit={(s) => run(`Выведено ${shareFmt(s)}.`, () => withdraw(wallet, s))}
                    />
                    </div>
                  </div>
                </>
              )}
            </>
          )}
        </section>
      ) : <section className="card"><h2>My Account</h2><p className="muted">Vault data is not available yet.</p></section>} />
      <Route
        path="/transactions"
        element={
          <section className="card">
            <p className="eyebrow">ACTIVITY</p>
            <h2>Transaction History</h2>

            <p className="muted">
              Operation results for your connected wallet
              during this session.
            </p>

            <div className="transaction-summary">
              <div>
                <span>Total operations</span>
                <strong>{walletTransactions.length}</strong>
              </div>

              <div>
                <span>Successful</span>
                <strong className="success-text">
                  {walletTransactions.filter(
                    (tx) => tx.kind === "ok"
                  ).length}
                </strong>
              </div>

              <div>
                <span>Errors</span>
                <strong className="bad">
                  {walletTransactions.filter(
                    (tx) => tx.kind === "error"
                  ).length}
                </strong>
              </div>
            </div>

            {!wallet ? (
              <div className="empty-state">
                <Wallet size={36} />
                <h3>Connect your wallet</h3>
                <p>Connect a wallet to view its session activity.</p>
              </div>
            ) : walletTransactions.length === 0 ? (
              <div className="empty-state">
                <History size={36} />
                <h3>No operations yet</h3>
                <p>Your session activity will appear here.</p>
              </div>
            ) : (
              <div className="table-wrapper">
                <table className="transaction-table">
                  <thead>
                    <tr>
                      <th>Operation</th>
                      <th>Date & Time</th>
                      <th>Status</th>
                      <th>Explorer</th>
                    </tr>
                  </thead>

                  <tbody>
                    {walletTransactions.map((tx) => (
                      <tr key={tx.id}>
                        <td>{tx.text}</td>

                        <td>
                          {new Date(tx.date).toLocaleString("en-GB")}
                        </td>

                        <td>
                          <span className={`tx-status ${tx.kind}`}>
                            {tx.kind === "ok"
                              ? "Successful"
                              : "Error"}
                          </span>
                        </td>

                        <td>
                          {tx.sig ? (
                            <a
                              href={EXPLORER("tx", tx.sig)}
                              target="_blank"
                              rel="noreferrer"
                            >
                              View ↗
                            </a>
                          ) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        }
      />
      <Route
        path="/about"
        element={
          <section className="card">
            <p className="eyebrow">OUR PROJECT</p>
            <h2>About Liquidity Vault</h2>

            <p className="muted">
              An educational blockchain project built on Solana
              Devnet for studying liquidity management and
              decentralized application architecture.
            </p>

            <h3>Technology Stack</h3>

            <div className="tech-stack">
              {["React", "TypeScript", "Rust", "Anchor",
                "Solana", "Raydium"].map((tech) => (
                <span key={tech}>{tech}</span>
              ))}
            </div>

            <h3>Development Team</h3>

            <div className="team-grid">
              {["aimanyerlan", "seutapol"].map((member) => (
                <article className="team-card" key={member}>
                  <div className="team-avatar">
                    {member.slice(0, 2).toUpperCase()}
                  </div>

                  <h3>@{member}</h3>
                  <p className="muted">Project Developer</p>

                  <a
                    href={`https://github.com/${member}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    GitHub Profile ↗
                  </a>
                </article>
              ))}
            </div>

            <div className="project-notice">
              Educational project. Solana Devnet only.
              No real funds.
            </div>
          </section>
        }
      />
      <Route path="*" element={<Navigate to="/overview" replace />} />
      </Routes>

      <footer className="muted small">
        <span>Liquidity Vault · Учебный проект · Devnet</span>
        <span>Команда: <a href="https://github.com/aimanyerlan">@aimanyerlan</a> · <a href="https://github.com/seutapol">@seutapol</a> · <a href="https://github.com/aimanyerlan/liquidity-vault">GitHub ↗</a></span>
      </footer>
      </main>
    </div>
  );
}
