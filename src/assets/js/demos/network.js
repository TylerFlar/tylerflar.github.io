// The same 16-bit XNOR and popcount used by the three-layer accelerator.
// Each bit encodes a sign. Zero is negative in the Python reference.
export function network(buffer) {
    const words = new DataView(buffer);
    let offset = 0;
    function unpack(n) {
        const values = new Uint16Array(n);
        for (let i = 0; i < n; i++, offset += 2) values[i] = words.getUint16(offset, true);
        return values;
    }
    const weights = [unpack(128 * 49), unpack(64 * 8), unpack(10 * 4)];
    const images = Array.from({ length: 100 }, () => unpack(49));
    const labels = new Uint8Array(buffer, offset, 100);
    function dense(input, layer) {
        const w = weights[layer];
        const scores = new Int16Array(w.length / input.length);
        let j = 0;
        for (let i = 0; i < scores.length; i++) {
            let total = 0;
            for (const word of input) {
                let bits = ~(word ^ w[j++]) & 65535;
                bits -= (bits >> 1) & 0x5555;
                bits = (bits & 0x3333) + ((bits >> 2) & 0x3333);
                bits = (bits + (bits >> 4)) & 0x0f0f;
                total += (bits & 255) + (bits >> 8);
            }
            scores[i] = 2 * total - 16 * input.length;
        }
        return scores;
    }
    function pack(values) {
        const bytes = new Uint16Array(values.length / 16);
        for (let i = 0; i < values.length; i++) if (values[i] <= 0) bytes[i >> 4] |= 1 << (i % 16);
        return bytes;
    }
    function predict(input) {
        const a = dense(input, 0);
        const b = dense(pack(a), 1);
        const scores = dense(pack(b), 2);
        const digit = scores.indexOf(Math.max(...scores));
        return { a, b, scores, digit };
    }
    return { images, labels, predict, dense, pack };
}
