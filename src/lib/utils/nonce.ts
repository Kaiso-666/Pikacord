// Discord snowflake nonce: (ms since Discord epoch 2015-01-01) << 22.
// Discord 358.15 drops mod-sent messages whose nonce isn't a valid snowflake.
export function makeNonce(): string {
    try {
        return ((BigInt(Date.now()) - 1420070400000n) << 22n).toString();
    } catch {
        return `${Date.now()}000000`;
    }
}
