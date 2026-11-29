import { PublicKey } from "@solana/web3.js";

export const RPC_URL: string = import.meta.env.VITE_RPC_URL || "https://api.devnet.solana.com";

// Программа vault (та, что задеплоена с недели 12)
export const PROGRAM_ID = new PublicKey("GUCvUxSVPPYudrxDT3RLf3ESEwmiFDJ273iwqoNm1YV2");

// Наш vault: TOKEN_A (AriRW57…) и пара TOKEN_B (G1Pn2x7…), пул недели 11
export const TOKEN_MINT = new PublicKey("AriRW57QNNSHEiqoCaiCZ78UUTwstrfDXBCf3iTE2YpZ");
export const PAIR_MINT = new PublicKey("G1Pn2x7iRkjG2ok9BW1m4tc26e6fN4Bueen97gbPG7jU");
export const POOL_ID = new PublicKey("3NQjUXCDL1j5tKMhpWv3yHpLU3xvN6aLRhWijngQienk");

export const TOKEN_SYMBOL = "TOKEN_A";

export const EXPLORER = (kind: "tx" | "address", id: string) =>
  `https://explorer.solana.com/${kind}/${id}?cluster=devnet`;