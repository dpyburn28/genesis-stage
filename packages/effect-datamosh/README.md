# Datamosh

`effect.datamosh` is a live-only feedback effect. It retains parts of the previous output according to luminance differences and a time-varying spawn pattern. The studio effect picker can add, reorder, disable, and mix it.

Its output depends on the frame history, so it declares `deterministic: false` and is rejected by the runtime in offline and scored modes. History starts from the current input and resets on resize or composition reload. Effect order changes the result, and intermediate buffers are 8-bit.
