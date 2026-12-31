"""写真を見る AI を作り直す。手順は docs/ai-model.md。

  python tools/ai-model/build.py export  <作業フォルダ> <TinyCLIP の複製> <重み .pt>
  python tools/ai-model/build.py look    <作業フォルダ> <clothing-dataset の複製>
  python tools/ai-model/build.py fit     <作業フォルダ> <TinyCLIP の複製>

配信物には入らない、開発用の道具。
"""
import base64, csv, hashlib, json, os, shutil, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from labels import COLORS, MATERIALS, PATTERNS, TYPES

NAME = 'TinyCLIP-ViT-40M-32-Text-19M'
MEAN = np.array([0.48145466, 0.4578275, 0.40821073], np.float32)
STD = np.array([0.26862954, 0.26130258, 0.27577711], np.float32)
step, WORK = sys.argv[1], sys.argv[2]
at = lambda *p: os.path.join(WORK, *p)


def clip(repo):
    import torch, open_clip
    open_clip.add_model_config(os.path.join(repo, 'src/open_clip/model_configs', NAME + '.json'))
    model = open_clip.create_model(NAME, force_quick_gelu=False)
    model.load_state_dict(torch.load(at('clip.pt'), map_location='cpu', weights_only=True))
    return model.eval(), open_clip.get_tokenizer(NAME)


def export(repo, weights):
    import onnx, torch
    from onnxruntime.quantization.matmul_nbits_quantizer import MatMulNBitsQuantizer
    sd = torch.load(weights, map_location='cpu', weights_only=True)
    sd = {k.replace('module.', ''): v.float() if v.is_floating_point() else v for k, v in sd.get('state_dict', sd).items()}
    torch.save(sd, at('clip.pt'))
    model, _ = clip(repo)

    class Look(torch.nn.Module):
        def __init__(self):
            super().__init__()
            self.visual = model.visual

        def forward(self, x):
            return torch.nn.functional.normalize(self.visual(x), dim=-1)

    torch.onnx.export(Look().eval(), (torch.randn(1, 3, 224, 224),), at('full.onnx'),
                      input_names=['pixels'], output_names=['embedding'], opset_version=17, dynamo=False)
    q = MatMulNBitsQuantizer(onnx.load(at('full.onnx')), bits=4, block_size=32, is_symmetric=True, accuracy_level=4)
    q.process()
    q.model.save_model_to_file(at('vision.onnx'))
    digest = hashlib.sha256(open(at('vision.onnx'), 'rb').read()).hexdigest()
    shutil.copy(at('vision.onnx'), at('closet-vision-%s.onnx' % digest[:12]))
    print('src/ai/model.json に書く値:', digest, os.path.getsize(at('vision.onnx')))


def look_part(job):
    import onnxruntime as ort
    from PIL import Image
    repo, k = job
    so = ort.SessionOptions()
    so.intra_op_num_threads = 1
    s = ort.InferenceSession(at('vision.onnx'), so)
    vecs, meta = [], []
    for r in list(csv.DictReader(open(os.path.join(repo, 'images.csv'))))[k::4]:
        try:
            im = Image.open(os.path.join(repo, 'images', r['image'] + '.jpg')).convert('RGB')
        except OSError:
            continue
        w, h = im.size
        c = min(w, h)
        im = im.crop(((w - c) // 2, (h - c) // 2, (w - c) // 2 + c, (h - c) // 2 + c)).resize((224, 224), Image.BICUBIC)
        x = ((np.asarray(im, np.float32) / 255 - MEAN) / STD).transpose(2, 0, 1)[None]
        vecs.append(s.run(None, {'pixels': x})[0][0])
        meta.append((r['sender_id'], r['label']))
    return np.array(vecs), np.array(meta)


def look(repo):
    with ProcessPoolExecutor(4) as pool:
        parts = list(pool.map(look_part, [(repo, k) for k in range(4)]))
    np.savez(at('looks.npz'), vecs=np.concatenate([p[0] for p in parts]), meta=np.concatenate([p[1] for p in parts]))


def fit(repo):
    import torch
    F = torch.nn.functional
    model, tok = clip(repo)
    N = lambda x: F.normalize(x, dim=-1)
    wrap = ['a photo of %s.', 'a product photo of %s on a white background.', 'a photo of %s lying on the floor.', '%s, a type of clothing.']
    tint = ['a photo of a %s shirt.', 'a photo of %s clothing.', 'a %s garment.', 'a photo of %s pants.']
    with torch.no_grad():
        enc = lambda texts: N(N(model.encode_text(tok(texts))).mean(0))
        T, P, M = [torch.stack([enc([t % p for p in row[-1] for t in wrap]) for row in rows]) for rows in (TYPES, PATTERNS, MATERIALS)]
        C = torch.stack([enc([t % en for t in tint]) for _, en in COLORS])

    d = np.load(at('looks.npz'))
    group = [t[2] for t in TYPES]
    classes = sorted({g for g in group if g})
    keep = np.array([l in classes for l in d['meta'][:, 1]])
    X, y, sender = torch.tensor(d['vecs'][keep]), torch.tensor([classes.index(l) for l in d['meta'][keep, 1]]), d['meta'][keep, 0]
    G = torch.zeros(len(TYPES), len(classes) + 1)
    for i, g in enumerate(group):
        G[i, classes.index(g) if g else len(classes)] = 1
    # 正解は 16 種類しか無いので、細かい種類の合計で学ばせる。写真の無い種類（バッグなど）は言葉のまま動かさない。
    total = lambda z: torch.stack([torch.logsumexp(z.masked_fill(G[:, c] == 0, -1e9), 1) for c in range(G.shape[1])], 1)
    free = G[:, :-1].sum(1, keepdim=True)

    def train(X, y):
        D, b = torch.zeros_like(T, requires_grad=True), torch.zeros(len(TYPES), requires_grad=True)
        opt = torch.optim.LBFGS([D, b], max_iter=120)

        def closure():
            opt.zero_grad()
            loss = F.cross_entropy(total(100 * X @ (T + D * free).T + b * free[:, 0]), y) + (D ** 2).sum() + 1e-3 * (b ** 2).sum()
            loss.backward()
            return loss
        opt.step(closure)
        return (T + D * free).detach(), (b * free[:, 0]).detach()

    # 正答率は、写真を送った人ごとに分けて測る。同じ人の似た写真が両側に入ると、高く出すぎる。
    people = sorted(set(sender), key=lambda s: -(sender == s).sum())
    load, fold = [0] * 5, {}
    for s in people:
        k = int(np.argmin(load))
        fold[s] = k
        load[k] += (sender == s).sum()
    f = np.array([fold[s] for s in sender])
    guess = torch.zeros_like(y)
    for k in range(5):
        W, b = train(X[f != k], y[f != k])
        guess[f == k] = total(100 * X[f == k] @ W.T + b).argmax(1)
    print('正答率（%d 枚・%d 人、送り主で 5 分割）: %.3f' % (len(y), len(people), (guess == y).float().mean()))

    W, b = train(X, y)

    def pack(m):
        s = m.abs().max().item() / 127
        return {'scale': s, 'data': base64.b64encode((m / s).round().clamp(-127, 127).to(torch.int8).numpy().tobytes()).decode()}
    json.dump({'dim': 512, 'types': [t[0] for t in TYPES], 'typeBias': [round(v, 4) for v in b.tolist()], 'typeVectors': pack(W),
               'patterns': [p[0] for p in PATTERNS], 'patternVectors': pack(P), 'materials': [m[0] for m in MATERIALS], 'materialVectors': pack(M),
               'colors': [c for c, _ in COLORS], 'colorVectors': pack(C)}, open(at('labels.json'), 'w'), ensure_ascii=False)


if __name__ == '__main__':
    {'export': export, 'look': look, 'fit': fit}[step](*sys.argv[3:])
