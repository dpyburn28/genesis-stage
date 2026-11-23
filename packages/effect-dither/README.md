# Dither

`effect.dither` is a deterministic, single-pass threshold dither. Scale changes the noise pattern, strength controls its intensity, and keepColor blends from monochrome to per-channel color. The studio effect picker can add, reorder, disable, and mix it.

Effect order changes the result: this effect quantizes its input, so placing it before another effect is not the same as placing it after that effect. Intermediate buffers are 8-bit; HDR parity is not guaranteed.
