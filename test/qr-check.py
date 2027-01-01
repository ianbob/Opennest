import json,subprocess,sys,qrcode,cv2,numpy as np,random
from qrcode.constants import ERROR_CORRECT_L,ERROR_CORRECT_M,ERROR_CORRECT_Q,ERROR_CORRECT_H
E={'L':ERROR_CORRECT_L,'M':ERROR_CORRECT_M,'Q':ERROR_CORRECT_Q,'H':ERROR_CORRECT_H}
random.seed(3);tests=[]
for e in 'LMQH':
  for n in [1,5,14,17,20,32,40,53,62,77,90,106,120,150,180,200,230]:
    tests.append([''.join(random.choice('ABCDEFGHJKMNPQRSTVWXYZ0123456789-/:.abcxyz') for _ in range(n)),e,random.randrange(8)])
tests.append(['https://hub.ecovive.example/t/EVL26-7K3M9QX','M',None]);tests.append(['Ñairobi ü','M',None])
js=json.loads(subprocess.check_output(['node',__import__('os').path.join(__import__('os').path.dirname(__file__),'qr-check.js'),__import__('os').path.join(__import__('os').path.dirname(__file__),'..','public','qr.js'),json.dumps(tests)]))
bad=0;dec=0
for (t,e,m),mat in zip(tests,js):
  if mat is None: continue
  if m is not None:
    q=qrcode.QRCode(error_correction=E[e],border=0,mask_pattern=m);q.add_data(qrcode.util.QRData(t.encode('utf-8'),mode=qrcode.constants.MODE_8BIT if hasattr(qrcode.constants,'MODE_8BIT') else 4));
    try: q.make(fit=True)
    except Exception as ex: continue
    ref=[''.join('1' if b else '0' for b in r) for r in q.get_matrix()]
    if ref!=mat: bad+=1;print('MISMATCH',e,len(t),q.version,len(mat))
  a=np.array([[0 if c=='1' else 255 for c in r] for r in mat],dtype=np.uint8);a=np.pad(a,4,constant_values=255);a=np.kron(a,np.ones((6,6),dtype=np.uint8))
  s,_,_=cv2.QRCodeDetector().detectAndDecode(a)
  if s==t: dec+=1
  else: print('DECODE FAIL',e,len(t),len(mat))
print('tests',len(tests),'matrix mismatches',bad,'decoded',dec)
