# SPLICE (456solutions.org /splice) — method notes

Paper: Splicing ViT Features for Semantic Appearance Transfer (Tumanyan, Bar-Tal, Bagon, Dekel, CVPR 2022, arXiv 2201.00424). Reference code: github.com/omerbt/Splice.

## What runs in the browser (lib/splice/engine.ts, branch `splice`)
- Feature net: DINO ViT-S/16 (facebook/dino-vits16, Apache-2.0), hand-written in tf.js. Weights converted to one fp16 blob, 43.3 MB (`public/models/splice/`, `scripts/splice/convert_dino.py`). Forward matches PyTorch/HF to ~3 decimals (lab/splice456/spike/ref.py).
- Generator: the paper's own G (Deep-Image-Prior "skip" U-Net, 16-32-64-128-128, skip 4, BN in train mode, LeakyReLU 0.2, bilinear up, sigmoid), trained from scratch per pair. Not a pixel/pyramid fallback; the U-Net was fast enough.
- Losses exactly as util/losses.py: 10·MSE(CLS(G(A crop)), CLS(B crop)) + MSE(keys-self-sim(G(A crop)), keys-self-sim(A crop)) + MSE(keys(G(B crop)), keys(B crop)) + the "entire A" ssim + cls terms every 75 steps. Keys = last block's keys, CLS = last block output (no final norm), as in the extractor.
- Adam lr 2e-3, betas (0, 0.99), no schedule. Augmentations as data/transforms.py (square crops ≥95%, flip, color jitter p .5, blur p .2).
- WebGPU backend, WebGL fallback.

## Differences from the paper code
1. ViT-S/16 instead of ViT-B/8 (B/8 = 4x tokens, 4x params; not browser-sized).
2. G works at 224 px (160–320 slider) instead of the full image; final output is bilinear-upscaled to ≤1024 px. Optional "Detail from structure" slider adds A's high-frequency luminance (off by default = pure paper output).
3. Augmented crops come from a pool of 24 per image made once (targets computed once), not fresh crops every step.
4. Default 1200 steps instead of 10000 (results are already right by ~1000; see r1/ strips).
5. Speed tricks with identical math (checked against autodiff, rel err ≤3e-6): A and B crops go through G and DINO as one batch of 2 (per-image norm stats); conv biases before norm layers dropped (norm cancels them); custom gradients for conv weights (im2col + split-K matmul) and instance norm, because tf.js WebGPU's Conv2DBackpropFilter / per-channel Sum were 70% of step time.

## Timing on the box (Radeon 780M, headless Chrome, WebGPU)
- DINO forward 26 ms; one training step 222–230 ms clean (446 ms before the gradient rewrite); ~290–310 ms when the CPU is busy / in the page with live previews.
- 1200 steps ≈ 4.5–6 min; 2000 steps ≈ 8 min. Model download 43 MB once (browser cache).
- Official PyTorch code, same ViT-S/16 + 224 px, on the box CPU: ~0.5 s/step.
