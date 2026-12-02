// Baked Other/Deco animation used to drive the live stage's emissive sign material.
export class LiveDecoTimeline {
    constructor(data) {
        this.fps = Math.max(1, Number(data?.fps) || 60);
        this.tracks = Array.isArray(data?.tracks) ? data.tracks : [];
    }

    evaluate(time) {
        if (!this.tracks.length) return null;
        const frame = Math.max(0, Number(time) || 0) * this.fps;
        const weightedColor = [0, 0, 0];
        let totalWeight = 0;
        let intensity = 0;
        let fallbackColor = [0, 0, 0];
        let count = 0;
        for (const track of this.tracks) {
            const samples = track.samples;
            if (!samples?.length) continue;
            const index = Math.min(Math.floor(frame), samples.length - 1);
            const next = Math.min(index + 1, samples.length - 1);
            const blend = Math.min(1, frame - index);
            const sample = samples[index].map((value, channel) => value * (1 - blend) + samples[next][channel] * blend);
            const weight = Math.max(0, sample[3]);
            for (let channel = 0; channel < 3; channel += 1) {
                weightedColor[channel] += sample[channel] * weight;
                fallbackColor[channel] += sample[channel];
            }
            totalWeight += weight;
            intensity = Math.max(intensity, weight);
            count += 1;
        }
        if (!count) return null;
        const color = totalWeight > 0
            ? weightedColor.map(value => value / totalWeight)
            : fallbackColor.map(value => value / count);
        return { color, intensity };
    }

    evaluateTrack(path, time) {
        const track = this.tracks.find(item => item.path === path);
        const samples = track?.samples;
        if (!samples?.length) return null;
        const frame = Math.max(0, Number(time) || 0) * this.fps;
        const index = Math.min(Math.floor(frame), samples.length - 1);
        const next = Math.min(index + 1, samples.length - 1);
        const blend = Math.min(1, frame - index);
        const values = samples[index].map((value, channel) => value * (1 - blend) + samples[next][channel] * blend);
        return { color: values.slice(0, 3), intensity: Math.max(0, values[3]) };
    }
}

