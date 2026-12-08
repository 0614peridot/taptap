# Starter kit candidate analysis

Measured 2026-11-28 with `node scripts/analyze-starter-candidates.mjs` (sources downmixed to mono, resampled to 44.1 kHz where needed). Only objective analysis was possible; no ear audition has been done.

Columns: dur ms | peak dBFS | DC | clipped samples (|x|>=0.9999) | time to last 5 ms window above -40/-60 dB re peak (ms) | end-RMS dBFS (last 5%, high = truncated) | attack-window (30 ms) energy bands <120 / 120-500 / 500-2k / 2-6k / >6k | centroid Hz

## kick

| Candidate | Dur | Peak | DC | Clip | Decay -40/-60 | End RMS | Attack bands | Centroid | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| tr808-fischer/BD5025.WAV | 500 | -4.06 | -0.00002 | 0 | 220/331 | -84.1 | 0.992 / 0.008 / 0 / 0 / 0 | 50 | Alternate (kick_808 audition): very clean but ~99% below 120 Hz even in the attack; likely inaudible on laptop speakers |
| sonic-pi/bd_808.wav | 559.8 | -2.35 | 0.00001 | 0 | 466/556 | -46.6 | 0.995 / 0.005 / 0 / 0 / 0 | 32 | Rejected: sub only, slow onset (0.29 ms) and truncated end |
| sonic-pi/bd_fat.wav | 232.2 | -6.06 | 0.00103 | 0 | 231/231 | -45.6 | 0.758 / 0.241 / 0.001 / 0 / 0 | 53 | SELECTED: clean (peak -6 dB, no clipping), 24% attack energy at 120-500 Hz so audible on laptop speakers, short controlled tail; CC0 verified on freesound |
| sonic-pi/bd_haus.wav | 219.9 | -0.08 | -0.00308 | 0 | 215/215 | -12.4 | 0.048 / 0.884 / 0.051 / 0.011 / 0.005 | 60 | Rejected: stereo, truncated end (end RMS -12 dB), DC -0.003 |
| sonic-pi/drum_bass_hard.wav | 695.2 | 0 | -0.00358 | 400 | 571/692 | -43.9 | 0.944 / 0.05 / 0.002 / 0.003 / 0 | 58 | Rejected: 400 clipped samples, truncated end |
| sonic-pi/drum_heavy_kick.wav | 270.1 | 0 | 0.0008 | 264 | 231/266 | -43.2 | 0.939 / 0.057 / 0 / 0.003 / 0.001 | 58 | Rejected: 264 clipped samples, sub-heavy |

## snare

| Candidate | Dur | Peak | DC | Clip | Decay -40/-60 | End RMS | Attack bands | Centroid | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| tr808-fischer/SD2550.WAV | 500 | -4.25 | -0.00003 | 0 | 110/195 | -81.5 | 0.001 / 0.755 / 0.017 / 0.144 / 0.084 | 1371 | Not chosen: 75% low body, less crack |
| tr808-fischer/SD2575.WAV | 500 | -2.66 | -0.00003 | 0 | 120/205 | -81.1 | 0 / 0.462 / 0.039 / 0.366 / 0.133 | 3387 | Alternate (snare_sd2575 audition): brighter/thinner |
| tr808-fischer/SD5050.WAV | 500 | -3.99 | -0.00002 | 0 | 105/190 | -81.5 | 0 / 0.608 / 0.02 / 0.263 / 0.108 | 2532 | SELECTED: balanced body (61% 120-500 Hz attack) plus 37% above 2 kHz, clean noise floor -81 dB, no clipping, dry |
| tr808-fischer/SD5075.WAV | 500 | -2.51 | -0.00002 | 0 | 110/200 | -81 | 0 / 0.288 / 0.034 / 0.465 / 0.213 | 4104 | Not chosen: thin, 68% above 2 kHz |
| sonic-pi/drum_snare_hard.wav | 444.9 | 0 | 0.00146 | 69 | 266/441 | -55.6 | 0.001 / 0.794 / 0.102 / 0.058 / 0.045 | 1487 | Rejected: 69 clipped samples, truncated end |
| sonic-pi/elec_snare.wav | 389.3 | 0 | 0.00184 | 17 | 371/386 | -42.5 | 0.077 / 0.436 / 0.093 / 0.383 / 0.01 | 911 | Rejected: 17 clipped samples, truncated end |
| sonic-pi/sn_dub.wav | 278.1 | -0.22 | 0.01681 | 0 | 271/276 | -39.6 | 0.033 / 0.657 / 0.012 / 0.08 / 0.217 | 4374 | Rejected: stereo, DC 0.017, truncated end |

## hihat

| Candidate | Dur | Peak | DC | Clip | Decay -40/-60 | End RMS | Attack bands | Centroid | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| tr808-fischer/CH.WAV | 250 | -5.04 | -0.00003 | 0 | 55/95 | -83.7 | 0 / 0 / 0 / 0.03 / 0.97 | 11005 | SELECTED: shortest hat (-60 dB at 95 ms), 97% above 6 kHz, no clip, clean floor |
| sonic-pi/drum_cymbal_closed.wav | 206.9 | -0.86 | 0.0002 | 0 | 135/205 | -57.8 | 0 / 0.006 / 0.019 / 0.173 / 0.801 | 9974 | Alternate (hihat_acoustic audition): acoustic, longer tail |
| sonic-pi/hat_raw.wav | 207.2 | -1.32 | 0 | 0 | 160/200 | -60.8 | 0 / 0 / 0 / 0.025 / 0.975 | 10252 | Rejected: 96 kHz source, truncated end |
| sonic-pi/hat_snap.wav | 166.7 | -2.75 | -0.00015 | 0 | 150/165 | -51.7 | 0 / 0.007 / 0.003 / 0.092 / 0.898 | 13870 | Not chosen: stereo, centroid 13.9 kHz (likely harsh), truncated end |
| sonic-pi/hat_tap.wav | 172 | -10.67 | -0.00003 | 0 | 165/170 | -53.2 | 0.003 / 0.005 / 0.03 / 0.08 / 0.882 | 15574 | Not chosen: quiet (-10.7 dB), truncated end |

## clap

| Candidate | Dur | Peak | DC | Clip | Decay -40/-60 | End RMS | Attack bands | Centroid | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| tr808-fischer/CP.WAV | 2000 | -2.95 | 0.00001 | 0 | 220/842 | -83.8 | 0 / 0.001 / 0.73 / 0.217 / 0.053 | 1927 | Alternate (clap_808 audition): coherent with 808 snare/hat but darker (73% 500-2k) |
| body-percussion/fingerclap_vl2_rr1.wav | 1449.2 | -19.6 | 0 | 0 | 256/566 | -100.7 | 0.001 / 0.02 / 0.089 / 0.637 / 0.253 | 3500 | Not chosen: finger clap, very quiet, 3.5 kHz thin |
| body-percussion/handclap_vl1_rr1.wav | 1621.7 | -14.1 | 0 | 0 | 241/1188 | -96.4 | 0.001 / 0.22 / 0.613 / 0.117 / 0.049 | 1559 | Not chosen: soft layer, darker (centroid 1.6 kHz), 0.8 ms lead |
| body-percussion/handclap_vl2_rr1.wav | 1625.4 | -10.63 | -0.00001 | 0 | 236/586 | -94.6 | 0.001 / 0.02 / 0.443 / 0.376 / 0.159 | 2733 | SELECTED: 55% above 2 kHz (brightest), floor -95 dB, 2.7 kHz centroid, -40 dB at 236 ms |
| body-percussion/handclap_vl2_rr3.wav | 1572.9 | -9.76 | -0.00001 | 0 | 241/581 | -102.9 | 0.001 / 0.038 / 0.534 / 0.305 / 0.122 | 2420 | Not chosen: duplicate-like take of rr1, less bright |
| sonic-pi/perc_snap.wav | 308 | 0 | 0.00022 | 6 | 160/291 | -64.4 | 0.062 / 0.015 / 0.019 / 0.729 / 0.175 | 4284 | Rejected: snap rather than clap, stereo, 6 clipped samples |

The untouched sources of every row except the decoded-only duplicates are stored beside this file. Human listening is still required (see the checklist).
