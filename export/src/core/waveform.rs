//! Audio waveform peak model and decoder hook (`symphonia` when `--features audio-decode`).

#[derive(Debug, Clone)]
pub struct WaveformData {
    pub peaks: Vec<f32>,
    pub duration: f64,
    pub sample_rate: u32,
}

impl WaveformData {
    /// Deterministic placeholder waveform used before a local audio/video file is opened.
    pub fn demo_preview(duration: f64) -> Self {
        let count = 900;
        let peaks = (0..count)
            .map(|i| {
                let t = i as f32 / count as f32;
                let env = (t * std::f32::consts::PI * 16.0).sin().abs();
                let detail = (t * 173.0).cos().abs() * 0.45 + 0.12;
                (env * 0.55 + detail * 0.45).clamp(0.06, 0.95)
            })
            .collect();
        Self {
            peaks,
            duration: duration.max(1.0),
            sample_rate: 48_000,
        }
    }
}

/// Decode an audio/video file into downsampled peak buckets.
/// Enable `--features audio-decode` in `Cargo.toml` to pull in `symphonia`.
#[cfg(not(feature = "audio-decode"))]
pub fn decode_waveform(_path: &std::path::Path, _buckets: usize) -> anyhow::Result<WaveformData> {
    anyhow::bail!("Audio decoding requires building with `--features audio-decode`")
}

#[cfg(feature = "audio-decode")]
pub fn decode_waveform(path: &std::path::Path, buckets: usize) -> anyhow::Result<WaveformData> {
    use symphonia::core::audio::SampleBuffer;
    use symphonia::core::codecs::DecoderOptions;
    use symphonia::core::formats::FormatOptions;
    use symphonia::core::io::MediaSourceStream;
    use symphonia::core::meta::MetadataOptions;
    use symphonia::core::probe::Hint;

    let file = std::fs::File::open(path)?;
    let mss = MediaSourceStream::new(Box::new(file), Default::default());
    let mut hint = Hint::new();
    if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
        hint.with_extension(ext);
    }

    let probed = symphonia::default::get_probe().format(
        &hint,
        mss,
        &FormatOptions::default(),
        &MetadataOptions::default(),
    )?;
    let mut format = probed.format;
    let track = format
        .default_track()
        .ok_or_else(|| anyhow::anyhow!("No playable audio track found"))?;
    let sample_rate = track.codec_params.sample_rate.unwrap_or(48_000);
    let track_id = track.id;

    let mut decoder =
        symphonia::default::get_codecs().make(&track.codec_params, &DecoderOptions::default())?;
    let mut samples: Vec<f32> = Vec::new();

    while let Ok(packet) = format.next_packet() {
        if packet.track_id() != track_id {
            continue;
        }
        if let Ok(decoded) = decoder.decode(&packet) {
            let mut buf = SampleBuffer::<f32>::new(decoded.capacity() as u64, *decoded.spec());
            buf.copy_interleaved_ref(decoded);
            let ch = decoded.spec().channels.count().max(1);
            for frame in buf.samples().chunks(ch) {
                let peak = frame.iter().fold(0.0_f32, |m, s| m.max(s.abs()));
                samples.push(peak);
            }
        }
    }

    let duration = samples.len() as f64 / sample_rate as f64;
    let bucket_count = buckets.max(64);
    let step = (samples.len() / bucket_count).max(1);
    let peaks: Vec<f32> = samples
        .chunks(step)
        .map(|chunk| chunk.iter().copied().fold(0.0_f32, f32::max))
        .collect();

    Ok(WaveformData {
        peaks,
        duration: duration.max(1.0),
        sample_rate,
    })
}
