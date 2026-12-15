"""Generate missing interface strings locally from reviewed English, using CT2 M2M-100."""
import sys, json, re, os
from pathlib import Path
import ctranslate2 as ct
import sentencepiece as sp
model=Path(os.environ.get('ORVIAN_M2M',sys.prefix))
tokenizer=sp.SentencePieceProcessor(model_file=str(model/'sentencepiece.bpe.model'))
translator=ct.Translator(str(model),device="cpu",compute_type="int8",intra_threads=6)
root=Path(__file__).resolve().parents[2]/'src/i18n/locales'
def load(code):return json.loads((root/(code+'.json')).read_text('utf8'))
def pieces(t):return re.split(r'(\{\w+\}|Orvian|https?://\S+)',t)
def eligible(w):return re.search('[a-zA-Z]',w) and w!='Orvian' and not w.startswith(('{','http'))
en=load('en')
for code in sys.argv[1:]:
 data=load(code)
 need={k:s for k,s in en.items() if k not in data}
 vocab=sorted(set(w.strip() for s in need.values() for w in pieces(s) if eligible(w)),key=len)
 translated={}
 for start in range(0,len(vocab),48):
  batch=vocab[start:start+48]
  result=translator.translate_batch([['__en__']+tokenizer.encode(w,out_type=str)+['</s>'] for w in batch],target_prefix=[['__'+code+'__']]*len(batch),beam_size=2,max_decoding_length=96,no_repeat_ngram_size=4)
  for original,r in zip(batch,result):
   translated[original]=tokenizer.decode(r.hypotheses[0][1:]).strip() or original
 for k,s in need.items():
  data[k]=''.join(w.replace(w.strip(),translated[w.strip()]) if eligible(w) else w for w in pieces(s))
 (root/(code+'.json')).write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')).replace('","','",\n"')+'\n','utf8')
 print(code,len(need),data.get('Ayarlar'),flush=True)