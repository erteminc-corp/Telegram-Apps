import json
seg={s[0]:s for s in json.load(open('seg.json'))};B=240/170*60;st=[];P=708
def add(n,a,b): st.append(dict(n=n,at=a,len=b-a,st=seg[n][1],have=seg[n][2],text=seg[n][3]))
add('street',390,558);add('wake',558,P)
pos=[0,2,4,5,6,6.5,7,7.5,8,9,11,12.5,14,16];nm='plow front ramp shop mini scatter flame tesla rocket tow leap save giant'.split()
c=[round(P+p*B) for p in pos]
for i,n in enumerate(nm): add(n,c[i],c[i+1])
t=c[-1];add('orbit',t,t+392);add('sting',t+392,t+392+64)
json.dump(dict(segs=st,cg=180,title=t,hit=round(t+4*B),end=t+392+64+34),open('time.json','w'));print(c,t,t+392+98)
for s in st:
    if s['len']>s['have']: print('short',s)
