import { describe, expect, it } from "vitest";
import { PublicKey } from "@solana/web3.js";
import { cardPdaFor, vaultPdaFor } from "./vault";
import { PROGRAM_ID } from "../config";

// Реальные аккаунты на devnet, которые создал сам контракт (наш демо-vault и карточка
// тестового кошелька). Mint зашит здесь, а не взят из vault-config.json: после
// `yarn setup-demo` конфиг меняется, а проверка seeds должна остаться.
const DEMO_MINT = new PublicKey("AriRW57QNNSHEiqoCaiCZ78UUTwstrfDXBCf3iTE2YpZ");
const DEMO_VAULT = "87A2SoyMKeWYFeT7FMJasqiuRE3Ag2CNBZQbL1y7bVf1";

describe("PDA совпадают с теми, что создал контракт", () => {
  it("vault: seeds [vault, token_mint]", () => {
    expect(vaultPdaFor(DEMO_MINT).toBase58()).toBe(DEMO_VAULT);
  });

  it("карточка: seeds [user_card, vault, user], а не [user_card, user, vault]", () => {
    const user = new PublicKey("9dxphrAwvbknrvjBnGg3FsN5nQooW3uLeK2kzJy9WiLG");
    const vault = new PublicKey(DEMO_VAULT);
    const expected = PublicKey.findProgramAddressSync(
      [Buffer.from("user_card"), vault.toBuffer(), user.toBuffer()],
      PROGRAM_ID
    )[0];
    expect(cardPdaFor(vault, user).toBase58()).toBe(expected.toBase58());
  });
});
