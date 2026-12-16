"use strict";
mountPlot(({ data, text, rect, line, gold, blue, mint, paper, dim, bg }) => {
    const parts = [data.repair, [], data.reference];
    const titles = ["Model repair", "Missing bars", "Original passage"];
    let mode = 0,
        audio,
        bus,
        from,
        started;
    const Audio = window.AudioContext || window.webkitAudioContext;
    // Render a small, local keyboard sound. Only schedule notes after a real
    // Play action. A single bus disconnect silences all future notes when switching excerpts.
    function play(t) {
        if (!Audio) return;
        audio ??= new Audio();
        audio.resume();
        bus = audio.createGain();
        bus.gain.value = 0.42;
        bus.connect(audio.destination);
        from = t;
        started = audio.currentTime + 0.025;
        for (const [a, b, pitch, velocity] of data.context.concat(parts[mode])) {
            if (b * 0.25 <= t) continue;
            const onset = started + Math.max(0, a * 0.25 - t);
            const end = started + b * 0.25 - t;
            const hz = 440 * 2 ** ((pitch - 69) / 12);
            for (const [ratio, gain] of [
                [1, 1],
                [2.004, 0.23],
                [3, 0.062]
            ]) {
                const osc = audio.createOscillator();
                const env = audio.createGain();
                osc.frequency.value = hz * ratio;
                const level = (0.11 * gain * velocity) / 110;
                env.gain.setValueAtTime(0, onset);
                env.gain.linearRampToValueAtTime(level, onset + 0.009);
                env.gain.exponentialRampToValueAtTime(level * 0.28, Math.max(onset + 0.012, end));
                env.gain.exponentialRampToValueAtTime(0.0001, end + 0.11);
                osc.connect(env).connect(bus);
                osc.start(onset);
                osc.stop(end + 0.12);
            }
        }
    }
    function stop() {
        if (!bus) return;
        bus.disconnect();
        bus = null;
        audio.suspend();
    }
    const X = (n) => 24 + n * 14;
    function draw(t, i) {
        mode = i;
        const body = parts[i];
        const color = i === 0 ? gold : i === 1 ? dim : blue;
        const cursor = t * 4;
        rect(X(8), 44, 448, 254, "#173339", 5);
        for (let pitch = 36; pitch <= 79; pitch++) {
            if ([1, 3, 6, 8, 10].includes(pitch % 12))
                rect(X(0), 287 - (pitch - 36) * 5.45, 672, 5, "#061b2177");
        }
        for (let n = 0; n <= 48; n += 8)
            line(
                [
                    [X(n), 44],
                    [X(n), 298]
                ],
                n === 8 || n === 40 ? color : "#2f4c51",
                2
            );
        text("Input", X(4), 24, mint, 21);
        text(titles[i], 360, 24, color, 22);
        text("Input", X(44), 24, mint, 21);
        for (const [a, b, p] of data.context.concat(body)) {
            const c = a >= 8 && a < 40 ? color : mint;
            rect(
                X(a) + 1,
                287 - (p - 36) * 5.45,
                Math.max(4, (b - a) * 14 - 2),
                6,
                a <= cursor && cursor < b ? paper : c,
                2
            );
        }
        if (i === 1) text("8 seconds missing", 360, 170, dim, 24);
        line(
            [
                [X(cursor), 39],
                [X(cursor), 298]
            ],
            paper,
            2.5
        );
    }
    return {
        end: 12,
        draw,
        play,
        stop,
        clock: () => (bus ? from + Math.max(0, audio.currentTime - started) : undefined)
    };
});
