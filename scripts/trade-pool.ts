import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { Raydium, DEV_API_URLS, TxVersion, PoolUtils } from "@raydium-io/raydium-sdk-v2";
import BN from "bn.js";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

const RPC_URL = process.env.DEVNET_RPC ?? "https://api.devnet.solana.com";
const POOL_FILE = path.join(__dirname, "..", "devnet-pool.json");
const AMOUNT = 20; // сколько токенов меняем в каждую сторону (целых)
const DECIMALS = 6;

function loadWallet(): Keypair {
  const keyPath = process.env.ANCHOR_WALLET ?? path.join(os.homedir(), ".config", "solana", "id.json");
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(keyPath, "utf-8"))));
}

async function main() {
  const owner = loadWallet();
  const connection = new Connection(RPC_URL, "confirmed");
  const pool = JSON.parse(fs.readFileSync(POOL_FILE, "utf-8"));
  const poolId: string = pool.poolId;

  const raydium = await Raydium.load({
    owner,
    connection,
    cluster: "devnet",
    disableFeatureCheck: true,
    disableLoadToken: true,
    blockhashCommitment: "finalized",
    urlConfigs: DEV_API_URLS,
  });

  const trade = async (inputMint: string, label: string) => {
    const { poolInfo, poolKeys, computePoolInfo, tickData } = await raydium.clmm.getPoolInfoFromRpc(poolId);
    const tokenOut = poolInfo.mintA.address === inputMint ? poolInfo.mintB : poolInfo.mintA;
    const amountIn = new BN(AMOUNT * 10 ** DECIMALS);
    const res = PoolUtils.computeAmountOutFormat({
      poolInfo: computePoolInfo,
      tickArrayCache: tickData[poolId],
      amountIn,
      tokenOut,
      slippage: 0.05,
      epochInfo: await raydium.fetchEpochInfo(),
    } as any);

    const { execute } = await raydium.clmm.swap({
      poolInfo,
      poolKeys,
      inputMint: new PublicKey(inputMint),
      amountIn,
      amountOutMin: res.minAmountOut.amount.raw,
      observationId: computePoolInfo.observationId,
      ownerInfo: { useSOLBalance: false },
      remainingAccounts: res.remainingAccounts,
      txVersion: TxVersion.V0,
    });
    const { txId } = await execute({ sendAndConfirm: true });
    console.log(label, `https://explorer.solana.com/tx/${txId}?cluster=devnet`);
  };

  await trade(pool.tokenA, "Обмен A → B:");
  await trade(pool.tokenB, "Обмен B → A:");
  console.log("Готово: пул торговал, позиция vault заработала комиссии.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});