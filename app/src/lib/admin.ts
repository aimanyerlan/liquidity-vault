// Админские действия vault (недели 12–13). Инструкции и аккаунты — как в tests/raydium.ts.
// Контракт сам проверяет, что вызывает админ (ошибка Unauthorized).
import { BN } from "@coral-xyz/anchor";
import { TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID, getAccount, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { ComputeBudgetProgram, Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import {
  DEV_API_URLS,
  DEVNET_PROGRAM_ID,
  PoolUtils,
  PositionInfoLayout,
  Raydium,
  TickUtils,
  getPdaExBitmapAccount,
  getPdaPersonalPositionAddress,
  getPdaTickArrayAddress,
} from "@raydium-io/raydium-sdk-v2";
import Decimal from "decimal.js";
import { PAIR_MINT, POOL_ID, TOKEN_MINT } from "../config";
import { connection, getProgram, vaultPda, vaultTokensBPda, vaultTokensPda } from "./vault";
import type { BrowserWallet } from "./wallet";

const CLMM = DEVNET_PROGRAM_ID.CLMM_PROGRAM_ID;
const MEMO = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
const TICK_SPACING = 60;
const SLIPPAGE = 0.05; // как в tests/raydium.ts (README пишет 5%)
const U64_MAX = new BN("18446744073709551615"); // «весь баланс»
const NONE = PublicKey.default;
const CU = ComputeBudgetProgram.setComputeUnitLimit({ units: 1_000_000 });

const writable = (pubkey: PublicKey) => ({ pubkey, isSigner: false, isWritable: true });
const startIndex = (tick: number) => TickUtils.getTickArrayStartIndexByTick(tick, TICK_SPACING);
const exBitmap = () => getPdaExBitmapAccount(CLMM, POOL_ID).publicKey;
const bn = (v: bigint) => new BN(v.toString());

// SDK нужен только для чтения пула и расчёта обмена, подписывает всё кошелёк.
// Поэтому владелец здесь фиктивный.
let raydiumClient: Raydium | undefined;
async function raydium(): Promise<Raydium> {
  if (!raydiumClient) {
    raydiumClient = await Raydium.load({
      owner: Keypair.generate().publicKey as any,
      connection,
      cluster: "devnet",
      disableFeatureCheck: true,
      disableLoadToken: true,
      blockhashCommitment: "finalized",
      urlConfigs: DEV_API_URLS,
    } as any);
  }
  return raydiumClient;
}

async function loadPool() {
  const r = await raydium();
  return r.clmm.getPoolInfoFromRpc(POOL_ID.toBase58());
}

const adminAccounts = (admin: PublicKey) => ({
  admin,
  vaultState: vaultPda,
  vaultTokenAccount: vaultTokensPda,
  vaultTokenAccountB: vaultTokensBPda,
});

/** Балансы vault: TOKEN_A и TOKEN_B. Нет аккаунта — 0. */
export async function vaultBalances(): Promise<{ a: bigint; b: bigint }> {
  const read = (acc: PublicKey) => getAccount(connection, acc).then((x) => x.amount).catch(() => 0n);
  const [a, b] = await Promise.all([read(vaultTokensPda), read(vaultTokensBPda)]);
  return { a, b };
}

export function addPair(wallet: BrowserWallet): Promise<string> {
  return getProgram(wallet)
    .methods.addPairToken()
    .accounts({
      vaultState: vaultPda,
      tokenMintB: PAIR_MINT,
      vaultTokenAccountB: vaultTokensBPda,
      admin: wallet.publicKey,
    } as any)
    .rpc();
}

/** Сборка swap: тот же расчёт и те же аккаунты, что в vaultSwap() из tests/raydium.ts. */
async function swapBuilder(wallet: BrowserWallet, amountIn: BN, aToB: boolean, quoteAmount: BN) {
  const { poolInfo, poolKeys, computePoolInfo, tickData } = await loadPool();
  const r = await raydium();
  const input = aToB ? TOKEN_MINT : PAIR_MINT;
  const output = aToB ? PAIR_MINT : TOKEN_MINT;
  const tokenOut = poolInfo.mintA.address === input.toBase58() ? poolInfo.mintB : poolInfo.mintA;
  const res = PoolUtils.computeAmountOutFormat({
    poolInfo: computePoolInfo,
    tickArrayCache: tickData[POOL_ID.toBase58()],
    amountIn: quoteAmount,
    tokenOut,
    slippage: SLIPPAGE,
    epochInfo: await r.fetchEpochInfo(),
  } as any);
  const poolVault = (mint: PublicKey) =>
    new PublicKey(poolInfo.mintA.address === mint.toBase58() ? poolKeys.vault.A : poolKeys.vault.B);

  return getProgram(wallet)
    .methods.swap(amountIn, res.minAmountOut.amount.raw, aToB)
    .accounts({
      ...adminAccounts(wallet.publicKey),
      ammConfig: new PublicKey(poolKeys.config.id),
      poolState: POOL_ID,
      inputVault: poolVault(input),
      outputVault: poolVault(output),
      observationState: computePoolInfo.observationId,
      inputVaultMint: input,
      outputVaultMint: output,
      clmmProgram: CLMM,
      tokenProgram: TOKEN_PROGRAM_ID,
      tokenProgram2022: TOKEN_2022_PROGRAM_ID,
      memoProgram: MEMO,
    } as any)
    .remainingAccounts([writable(exBitmap()), ...res.remainingAccounts.map(writable)])
    .preInstructions([CU]);
}

/** A → B: часть TOKEN_A уходит в пул, vault переходит в режим «в рынке». */
export async function swapAToB(wallet: BrowserWallet, amount: bigint): Promise<string> {
  return (await swapBuilder(wallet, bn(amount), true, bn(amount))).rpc();
}

/** B → A одной транзакцией со sync_vault: меняем весь TOKEN_B из vault (как в тесте). */
export async function swapBackAndSync(wallet: BrowserWallet): Promise<string> {
  const { b } = await vaultBalances();
  if (b === 0n) throw new Error("В vault нет TOKEN_B: обменивать нечего");
  const syncIx = await getProgram(wallet).methods.syncVault().accounts(adminAccounts(wallet.publicKey) as any).instruction();
  return (await swapBuilder(wallet, U64_MAX, false, bn(b))).postInstructions([syncIx]).rpc();
}

export function syncVault(wallet: BrowserWallet): Promise<string> {
  return getProgram(wallet).methods.syncVault().accounts(adminAccounts(wallet.publicKey) as any).rpc();
}

/**
 * Открыть позицию в диапазоне priceLow–priceHigh (по умолчанию 0.8–1.25, как в тесте).
 * amountA — сколько TOKEN_A кладём. Второй токен берётся из vault сколько нужно, но не больше всего, что там есть.
 */
export async function openPosition(
  wallet: BrowserWallet,
  amountA: bigint,
  priceLow = 0.9,
  priceHigh = 1.1
): Promise<string> {
  const state = await getProgram().account.vaultState.fetch(vaultPda);
  if (!state.positionNftMint.equals(NONE)) throw new Error("Позиция уже открыта: сначала закройте её");
  const { a, b } = await vaultBalances();
  if (amountA <= 0n || amountA > a) throw new Error(`В vault только ${a} единиц TOKEN_A`);

  const { poolInfo, poolKeys } = await loadPool();
  const aIsToken0 = poolInfo.mintA.address === TOKEN_MINT.toBase58();
  const tickAt = (price: number) => TickUtils.getPriceAndTick({ poolInfo, price: new Decimal(price), baseIn: true }).tick;
  const tickLower = tickAt(priceLow);
  const tickUpper = tickAt(priceHigh);

  // base — тот токен, сумма которого задана точно (наш TOKEN_A), второй — «максимум»
  const [amount0, amount1, base0] = aIsToken0
    ? [bn(amountA), bn(b), true]
    : [bn(b), bn(amountA), false];

  const nft = Keypair.generate(); // NFT позиции: создаётся здесь, подписывает и кошелёк админа
  return getProgram(wallet)
    .methods.openPosition(tickLower, tickUpper, startIndex(tickLower), startIndex(tickUpper), amount0, amount1, base0)
    .accounts({
      ...adminAccounts(wallet.publicKey),
      poolState: POOL_ID,
      positionNftMint: nft.publicKey,
      positionNftAccount: getAssociatedTokenAddressSync(nft.publicKey, vaultPda, true, TOKEN_2022_PROGRAM_ID),
      personalPosition: getPdaPersonalPositionAddress(CLMM, nft.publicKey).publicKey,
      tickArrayLower: getPdaTickArrayAddress(CLMM, POOL_ID, startIndex(tickLower)).publicKey,
      tickArrayUpper: getPdaTickArrayAddress(CLMM, POOL_ID, startIndex(tickUpper)).publicKey,
      tokenVault0: new PublicKey(poolKeys.vault.A),
      tokenVault1: new PublicKey(poolKeys.vault.B),
      vault0Mint: new PublicKey(poolInfo.mintA.address),
      vault1Mint: new PublicKey(poolInfo.mintB.address),
      clmmProgram: CLMM,
    } as any)
    .remainingAccounts([writable(exBitmap())])
    .preInstructions([CU])
    .signers([nft])
    .rpc();
}

/** Текущая позиция vault: NFT, аккаунт позиции и её диапазон тиков (читаем из сети). */
async function currentPosition() {
  const state = await getProgram().account.vaultState.fetch(vaultPda);
  if (state.positionNftMint.equals(NONE)) throw new Error("Позиции нет");
  const nft = state.positionNftMint;
  const personalPosition = getPdaPersonalPositionAddress(CLMM, nft).publicKey;
  const info = await connection.getAccountInfo(personalPosition);
  if (!info) throw new Error("Аккаунт позиции не найден в сети");
  const layout = PositionInfoLayout.decode(info.data) as any;
  return { nft, personalPosition, tickLower: Number(layout.tickLower), tickUpper: Number(layout.tickUpper) };
}

async function positionAccounts(wallet: BrowserWallet) {
  const pos = await currentPosition();
  const { poolKeys } = await loadPool();
  return {
    ...adminAccounts(wallet.publicKey),
    poolState: POOL_ID,
    positionNftMint: pos.nft,
    positionNftAccount: getAssociatedTokenAddressSync(pos.nft, vaultPda, true, TOKEN_2022_PROGRAM_ID),
    personalPosition: pos.personalPosition,
    tokenVault0: new PublicKey(poolKeys.vault.A),
    tokenVault1: new PublicKey(poolKeys.vault.B),
    tickArrayLower: getPdaTickArrayAddress(CLMM, POOL_ID, startIndex(pos.tickLower)).publicKey,
    tickArrayUpper: getPdaTickArrayAddress(CLMM, POOL_ID, startIndex(pos.tickUpper)).publicKey,
    vault0Mint: new PublicKey(poolKeys.mintA.address),
    vault1Mint: new PublicKey(poolKeys.mintB.address),
    clmmProgram: CLMM,
    tokenProgram: TOKEN_PROGRAM_ID,
    tokenProgram2022: TOKEN_2022_PROGRAM_ID,
    memoProgram: MEMO,
    systemProgram: SystemProgram.programId,
  } as any;
}

/** Собрать комиссии позиции в vault (позиция остаётся). */
export async function collectFees(wallet: BrowserWallet): Promise<string> {
  return getProgram(wallet)
    .methods.collectFees()
    .accounts(await positionAccounts(wallet))
    .remainingAccounts([writable(exBitmap())])
    .preInstructions([CU])
    .rpc();
}

/**
 * Закрыть позицию: всё вернётся в vault, рента — админу.
 * Минимумы 0 — как в тесте. Методичка просит задавать минимум: это место для доработки.
 */
export async function closePosition(wallet: BrowserWallet): Promise<string> {
  return getProgram(wallet)
    .methods.closePosition(new BN(0), new BN(0))
    .accounts(await positionAccounts(wallet))
    .remainingAccounts([writable(exBitmap())])
    .preInstructions([CU])
    .rpc();
}

export async function loadPoolPrice(): Promise<number> {
  const { poolInfo } = await loadPool();

  const price = Number(poolInfo.price);

  if (!Number.isFinite(price) || price <= 0) {
    throw new Error("Pool price is unavailable");
  }

  return price;
}

export async function loadPositionRange() {
  const position = await currentPosition();
  const { poolInfo } = await loadPool();

  const decimalsA = poolInfo.mintA.decimals;
  const decimalsB = poolInfo.mintB.decimals;

  const tickToPrice = (tick: number) =>
    Math.pow(1.0001, tick) *
    Math.pow(10, decimalsA - decimalsB);

  return {
    lower: tickToPrice(position.tickLower),
    upper: tickToPrice(position.tickUpper),
    current: Number(poolInfo.price),
  };
}