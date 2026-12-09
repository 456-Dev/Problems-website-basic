# Convert facebook/dino-vits16 (Apache-2.0) pytorch_model.bin -> fp16 blob + manifest for tf.js.
# Linear weights stored [in,out]; q,k,v fused to [384,1152]; patch conv -> [768,384] with (ky,kx,c) order.
import sys, json, torch, numpy as np
src, out = sys.argv[1], sys.argv[2]
sd = torch.load(src, map_location='cpu', weights_only=True)
sd = {k.replace('vit.', ''): v.float().numpy() for k, v in sd.items()}
T = []
def add(name, arr): T.append((name, np.ascontiguousarray(arr, dtype=np.float32)))
add('cls', sd['embeddings.cls_token'].reshape(1, 384))
add('pos', sd['embeddings.position_embeddings'].reshape(197, 384))
w = sd['embeddings.patch_embeddings.projection.weight']  # O,C,ky,kx
add('patch_w', w.transpose(2, 3, 1, 0).reshape(768, 384))
add('patch_b', sd['embeddings.patch_embeddings.projection.bias'])
for i in range(12):
    p = f'encoder.layer.{i}.'
    a = p + 'attention.attention.'
    add(f'b{i}.ln1_g', sd[p + 'layernorm_before.weight']); add(f'b{i}.ln1_b', sd[p + 'layernorm_before.bias'])
    add(f'b{i}.qkv_w', np.concatenate([sd[a + n + '.weight'].T for n in ('query', 'key', 'value')], 1))
    add(f'b{i}.qkv_b', np.concatenate([sd[a + n + '.bias'] for n in ('query', 'key', 'value')]))
    add(f'b{i}.proj_w', sd[p + 'attention.output.dense.weight'].T); add(f'b{i}.proj_b', sd[p + 'attention.output.dense.bias'])
    add(f'b{i}.ln2_g', sd[p + 'layernorm_after.weight']); add(f'b{i}.ln2_b', sd[p + 'layernorm_after.bias'])
    add(f'b{i}.fc1_w', sd[p + 'intermediate.dense.weight'].T); add(f'b{i}.fc1_b', sd[p + 'intermediate.dense.bias'])
    add(f'b{i}.fc2_w', sd[p + 'output.dense.weight'].T); add(f'b{i}.fc2_b', sd[p + 'output.dense.bias'])
man, blobs, off = [], [], 0
for n, a in T:
    b = a.astype(np.float16).tobytes(); man.append({'name': n, 'shape': list(a.shape), 'offset': off}); off += len(b); blobs.append(b)
import os; os.makedirs(out, exist_ok=True)
open(f'{out}/dino-vits16.f16.bin', 'wb').write(b''.join(blobs))
json.dump({'model': 'facebook/dino-vits16', 'license': 'Apache-2.0', 'dtype': 'float16', 'bytes': off, 'tensors': man}, open(f'{out}/dino-vits16.json', 'w'))
np.savez('/tmp/dino-dl/w32.npz', **{n: a for n, a in T})
print(off / 1e6, 'MB', len(man), 'tensors')
