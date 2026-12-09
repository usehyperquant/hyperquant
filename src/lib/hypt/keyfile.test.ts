import { test } from "node:test";
import assert from "node:assert/strict";
import { checkKeyFile, decryptKey, encryptKey } from "./keyfile";
import { hexOf, keygen } from "./slh";

const FAST = 100_000; // the minimum the reader accepts; the default is 600,000

test("an encrypted key file round-trips with the passphrase", async () => {
  const k = keygen();
  const f = await encryptKey({ ...k, passphrase: "correct horse battery", label: "laptop", iterations: FAST });
  assert.equal(checkKeyFile(f), null);
  assert.equal(f.keyHash, k.keyHash);
  assert.ok(!JSON.stringify(f).includes(hexOf(k.secretKey).slice(2, 66)), "secret key must not appear in the file");
  const back = await decryptKey(f, "correct horse battery");
  assert.equal(hexOf(back.secretKey), hexOf(k.secretKey));
});

test("wrong passphrase, swapped public key and short passphrases are refused", async () => {
  const k = keygen();
  const f = await encryptKey({ ...k, passphrase: "correct horse battery", iterations: FAST });
  await assert.rejects(decryptKey(f, "wrong horse battery"), /Wrong passphrase/);
  const other = keygen();
  await assert.rejects(decryptKey({ ...f, publicKey: hexOf(other.publicKey), keyHash: other.keyHash }, "correct horse battery"), /Wrong passphrase/);
  assert.match(String(checkKeyFile({ ...f, keyHash: other.keyHash })), /keyHash/);
  await assert.rejects(encryptKey({ ...k, passphrase: "short" }), /at least/);
});
