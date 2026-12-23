/* NOXEL X1 • WebGL renderer. The same mesh also runs on the CPU when GL is unavailable. */
'use strict';
window.createCamera = async function (surface) {
  const mesh=window.NoxelMesh;
  if(!mesh) throw new Error('No model data');
  const raw=Uint8Array.from(atob(mesh.data),c=>c.charCodeAt(0));
  const stream=new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'));
  const bytes=await new Response(stream).arrayBuffer();
  const count=mesh.count;
  if(bytes.byteLength!==count*10+4*mesh.n) throw new Error('Invalid model data');
  const encoded=new Int16Array(bytes,0,3*count);
  const normals=new Int8Array(bytes,6*count,3*count);
  const materials=new Uint8Array(bytes,9*count,count);
  const indices=new Uint32Array(mesh.n);
  const start=10*count, deltas=new DataView(bytes);
  const vertices=new Float32Array(7*count);
  for(let a=0;a<3;a++) {
    let coord=0;
    for(let v=0;v<count;v++){
      const index=a*count+v;
      coord=(coord+encoded[index])<<16>>16;
      vertices[v*7+a]=coord/360;
      vertices[v*7+a+3]=normals[index]/127;
      vertices[v*7+6]=materials[v];
    }
  }
  let id=0;
  for(let i=0;i<mesh.n;i++) indices[i]=id+=deltas.getInt32(start+4*i,true);

  const finishes={burgundy:[.473,.171,.236],green:[.225,.332,.289],silver:[.735,.731,.712],black:[.15,.155,.16]};
  // Pattern colors are in display space. The lighting pass adds brushed and coated highlights.
  const palette=['08090b','803147','5f212f','222326','39393b','faf9f5','0a121a','111215','172938','191a1d','a0122b','020203','595960','f23722','b5b6bb','d7d5d2','919497','edbf6b','131417','11151a','121215','ff5744','ea8953'];
  const rgb=new Float32Array(palette.flatMap(k=>[0,2,4].map(x=>parseInt(k.slice(x,x+2),16)/255)));
  const rad=Math.PI/180;
  function frame(state){
    const a=state[0]*rad,p=state[1]*rad,r=state[2]*rad;
    const c=Math.cos(a),s=Math.sin(a),cp=Math.cos(p),sp=Math.sin(p),cr=Math.cos(r),sr=Math.sin(r);
    return [c*cr-s*sp*sr,s*cr+c*sp*sr,cp*sr, -c*sr-s*sp*cr,-s*sr+c*sp*cr,cp*cr, s*cp,-c*cp,sp];
  }
  const vs=`#version 300 es
  layout(location=0) in vec3 position;
  layout(location=1) in vec3 norm;
  layout(location=2) in float material;
  uniform vec3 rightAxis,upAxis,axis,center;
  uniform float zoom;
  uniform vec3 colors[23],coat;
  out vec3 n,local,P,base;
  flat out int m;
  void main(){
    vec3 p=position-center;
    P=vec3(dot(p,rightAxis),dot(p,upAxis),dot(p,axis));
    n=vec3(dot(norm,rightAxis),dot(norm,upAxis),dot(norm,axis));
    local=position; m=int(material+.1);
    base=m==1?coat:(m==2?coat*vec3(.7,.68,.69):colors[m]);
    float w=418.-P.z;
    gl_Position=vec4(P.x*zoom,P.y*zoom*1.333333,1.28*w-500.,w);
  }`;
  const fs=`#version 300 es
  precision highp float;
  precision highp int;
  in vec3 n,local,P,base;
  flat in int m;
  uniform vec3 axis;
  out vec4 pixel;
  float hash(vec2 p) {
    vec3 p3=fract(p.xyx*vec3(.1031,.1030,.0973));
    p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);
  }
  float noise(vec2 q){
    vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
  }
  float boxlight(vec3 q,vec3 d,vec3 w,float k){
    vec3 t=abs(q-normalize(d))-w;
    return 1.-smoothstep(-k,k,max(max(t.x,t.y),t.z));
  }
  float pane(vec2 p,vec2 r){
    vec2 q=abs(p)-r;return 1.-smoothstep(-.028,.028,max(q.x,q.y));
  }
  vec3 optics(vec2 uv) {
    vec2 v=vec2(axis.x,-axis.z);
    vec2 internal=uv-0.13*v;
    float l=length(internal);
    vec3 color=vec3(.026,.049,.065)+vec3(.028,.055,.058)*(1.-l);
    color+=smoothstep(.46,.48,l)*vec3(.077,.072,.096)*(.86+.16*sin(l*68.));
    color*=.85+.17*uv.y;
    color+=vec3(.055,.053,.09)*pow(max(0.,1.-length(uv+v*.77)),2.);
    for (int i=0;i<4;i++) {
      float t=float(i);
      vec2 f=uv/(1.-.177*t)+v*1.05;
      color+=vec3(.08,.055,.11)*exp(-7.*length(f-vec2(-.1,.29)));
      vec3 hue=i==0?vec3(.18,.14,.32):i==1?vec3(.02,.45,.47):i==2?vec3(.27,.37,.10):vec3(.60,.25,.095);
      color+=hue*(pane(f-vec2(.29,.2),vec2(.07,.39))+.71*pane(f-vec2(-.49,.67),vec2(.22,.048))+.3*pane(f-vec2(-.75,-.13),vec2(.12,.29)));
    }
    return color*(1.-.68*smoothstep(.83,1.0,length(uv)));
  }
  void main(){
    vec3 N=normalize(n);
    if(!gl_FrontFacing)N=-N;
    vec3 V=normalize(vec3(0,0,418.)-P);
    vec3 dn=vec3(0);
    float grit=hash(gl_FragCoord.xy*.92)-.5;
    float rough=.18;
    if(m==2||m==20){
      vec2 q=vec2(local.x-local.y*.875,local.z+local.y*.36);
      vec2 tex=vec2(noise(2.35*q),noise(2.35*q+11.6))-.5;
      dn=vec3(tex*.58,grit*.33);
      rough=.31;
    } else if(m==1||m==3||m==4)dn=vec3(grit*.075,grit*-.087,0.);
    N=normalize(N+dn);
    float nv=clamp(dot(N,V),0.,1.);
    vec3 R=reflect(-V,N);
    float k1=max(0.,dot(N,normalize(vec3(-.53,.83,.67))));
    float k2=max(0.,dot(N,normalize(vec3(.88,.62,.2))));
    float L=.49+.64*k1+.34*k2+N.y*.11;
    float fr=pow(1.-nv,3.);
    float glint=boxlight(R,vec3(-.4,.85,.56),vec3(.61,.25,.28),rough)*.40+
      boxlight(R,vec3(.92,.35,.28),vec3(.08,.45,.11),rough*.76)*.36+
      boxlight(R,vec3(.6,.62,-.60),vec3(.58,.24,.13),rough)*.68+
      boxlight(R,vec3(-.80,.03,-.43),vec3(.18,.59,.19),rough)*.52+
      boxlight(R,vec3(-.7,-.4,.45),vec3(.5,.05,.1),rough)*.11;
    float ss=.62;
    if(m==11||m==0||m==18)ss=.18;
    if(m==2||m==20) ss=.26;
    if(m==1)ss=.46;
    float rr=length(local.xz-vec2(6.5,-3.7));
    float ao=1.;
    if(local.y< -19.&&local.y> -23.)ao*=.54+.46*smoothstep(33.,46.,rr);
    if(m==1&&local.z>38.)ao*=.72+.28*smoothstep(10.,20.,abs(local.x+28.));
    if((m==1||m==2)&&local.x< -20.&&local.y< -20.)ao*=.80+.20*smoothstep(12.,18.,abs(local.x+48.));
    if(local.y< -65.&&rr<26.)ao*=.26+.74*smoothstep(19.,26.,rr);
    vec3 color=(base*L+vec3(.95,.985,1.)*(glint*(ss+fr*.23)+.14*fr+(.025+.023*N.y))*ss*1.48)*ao;
    if(m==5||m==14)color=base*(.84+.18*k1);
    if(m==6||m==19)color=base+vec3(.019,.03,.042)*N.y+vec3(.75,.82,.91)*(.11*R.y+.44*glint+.13*fr);
    if(local.y< -67.&&rr<18.6)color=optics((local.xz-vec2(6.5,-3.7))/18.6);
    pixel=vec4(color+grit*.016,1.);
  }`;
  function gpu(gl) {
    const program=gl.createProgram();
    for(const [k,src] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){
      const sh=gl.createShader(k);gl.shaderSource(sh,src);gl.compileShader(sh);
      if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
      gl.attachShader(program,sh);
    }
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const loc=name=>gl.getUniformLocation(program,name);
    const u=['rightAxis','upAxis','axis','center','zoom','coat'].map(loc);
    gl.uniform3fv(loc('colors[0]'),rgb);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
    for(let i=0;i<3;i++){
      gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,i===2?1:3,gl.FLOAT,false,28,i*12);
    }
    gl.clearColor(0,0,0,0);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
    return (state,finish)=>{
      const mat=frame(state);
      gl.viewport(0,0,surface.width,surface.height);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      for(let i=0;i<3;i++)gl.uniform3fv(u[i],mat.slice(i*3,i*3+3));
      gl.uniform3fv(u[3],state.slice(4,7));gl.uniform1f(u[4],836/state[3]);
      gl.uniform3fv(u[5],finishes[finish]);
      gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_INT,0);
    };
  }
  function software(ctx){
    let image,buffer,depth;
    const xy=new Float32Array(count*3),shade=new Float32Array(count),palette=new Float32Array(rgb);
    function triangle(i,j,k,w,h){
      const a=i*3,b=j*3,c=k*3,x=xy[a],y=xy[a+1],bx=xy[b],by=xy[b+1],cx=xy[c],cy=xy[c+1];
      const e=bx-x,f=by-y,g=cx-x,u=cy-y,det=e*u-f*g;
      if(det>=-0.015)return;
      const x0=Math.max(0,Math.ceil(Math.min(x,bx,cx))),x1=Math.min(w-1,Math.floor(Math.max(x,bx,cx)));
      const y0=Math.max(0,Math.ceil(Math.min(y,by,cy))),y1=Math.min(h-1,Math.floor(Math.max(y,by,cy)));
      if(x0>x1||y0>y1)return;
      const za=xy[a+2],zb=xy[b+2]-za,zc=xy[c+2]-za,sa=shade[i],sb=shade[j]-sa,sc=shade[k]-sa;
      const mat=materials[i],r=palette[mat*3],green=palette[mat*3+1],blue=palette[mat*3+2];
      const br=u/det,cr=-f/det;
      const isLens=vertices[i*7+1]<-67;
      for(let row=y0;row<=y1;++row){
        let wb=((x0-x)*u-(row-y)*g)/det,wc=((row-y)*e-(x0-x)*f)/det;
        let pixel=row*w+x0;
        for(let col=x0;col<=x1;++col,pixel++,wb+=br,wc+=cr){
          if(wb<-.0005||wc<-.0005||wb+wc>1.0005)continue;
          const z=za+wb*zb+wc*zc;if(z<depth[pixel])continue;
          depth[pixel]=z;
          if(isLens) {
            const dx=(vertices[i*7]*(1-wb-wc)+vertices[j*7]*wb+vertices[k*7]*wc-6.5)/18.7;
            const dy=(vertices[i*7+2]*(1-wb-wc)+vertices[j*7+2]*wb+vertices[k*7+2]*wc+3.7)/18.7;
            const l=dx*dx+dy*dy;
            if(l<1) {
              const light=Math.max(0,1-Math.abs(dx-.47)*5-Math.abs(dy-.26)*1.45);
              const lum=(l>.25?17+Math.sin(l*47)*5:6)+18*Math.max(0,1-Math.abs(l-.69)*9)+15*Math.max(0,1-Math.abs(l-.32)*7);
              buffer[pixel]=0xff000000|((lum+18+139*light)<<16)|((lum+8+128*light)<<8)|(lum+52*light);
              continue;
            }
          }
          let s=sa+wb*sb+wc*sc;
          if(mat===2||mat===20||mat===1){
            let seed=Math.imul(col,374761393)+Math.imul(row,668265263);
            seed=Math.imul(seed^(seed>>>13),1274126177);
            s+=((seed>>>16)/65536-.5)*(mat===1?.043:.29);
          }
          const light=Math.min(1.18,s),shine=115*Math.max(0,s-1.12);
          buffer[pixel]=0xff000000|Math.min(255,r*light+shine)|Math.min(255,green*light+shine)<<8|Math.min(255,blue*light+shine*1.03)<<16;
        }
      }
    }
    return (state,finish)=>{
      const [a,b,c,d,e,f,g,h,j]=frame(state);
      const w=surface.width,H=surface.height;
      if(!image||image.width!==w||image.height!==H){
        image=ctx.createImageData(w,H);buffer=new Uint32Array(image.data.buffer);depth=new Float32Array(w*H);
      }
      buffer.fill(0);depth.fill(-1e5);
      palette.set(finishes[finish],3);palette.set(finishes[finish].map(v=>v*.69),6);
      for(let m=0;m<palette.length;m++)palette[m]*=255;
      const scale=w*418/state[3],cx=state[4],cy=state[5],cz=state[6];
      for(let v=0,offset=0;v<count;v++,offset+=7){
        const x=vertices[offset]-cx,y=vertices[offset+1]-cy,z=vertices[offset+2]-cz;
        const zz=g*x+h*y+j*z,k=scale/(418-zz);
        const l=v*3;xy[l]=w*.5+k*(a*x+b*y+c*z);xy[l+1]=H*.5-k*(d*x+e*y+f*z);xy[l+2]=zz;
        const A=vertices[offset+3],B=vertices[offset+4],C=vertices[offset+5];
        const nx=A*a+B*b+C*c,ny=A*d+B*e+C*f,nz=A*g+B*h+C*j;
        const key=Math.max(0,ny*.75-nx*.39+nz*.53),side=Math.max(0,nx*.91+ny*.35+nz*.18);
        const t=Math.max(0,-.22*nx+.45*ny+.868*nz),s=Math.max(0,.65*nx+.3*ny+.698*nz);
        const t2=t*t,t4=t2*t2,t8=t4*t4,s2=s*s,s4=s2*s2,s8=s4*s4;
        const spec=(t8*t8*t8*t8+.86*s8*s8*s8*s8)+.22*(1-nz)*(1-nz);
        shade[v]=.51+key*.69+side*.43+(materials[v]===2?.32:1.15)*spec;
      }
      for(let i=0;i<indices.length;i+=3)triangle(indices[i],indices[i+1],indices[i+2],w,H);
      ctx.putImageData(image,0,0);palette.set(rgb);
    };
  }
  let gl=surface.getContext('webgl2',{antialias:true,alpha:true,preserveDrawingBuffer:true,powerPreference:'low-power'});
  const render=gl?gpu(gl):software(surface.getContext('2d'));
  return {
    gpu:!!gl,
    draw(state,finish,quality=1,fixedWidth=0) {
      const cap=quality>=1?(gl?2688:2180):(gl?2152:1600);
      const ratio=Math.min(Math.max(devicePixelRatio,quality>=1?(gl?1.56:1.86):1),2);
      const displayWidth=fixedWidth||(quality>=1?Math.max(surface.clientWidth,surface.getBoundingClientRect().width):surface.clientWidth);
      const pixels=Math.min(cap,Math.max(420,displayWidth*ratio))*quality;
      const w=4*Math.round(Math.max(pixels,quality<1?532:420)/4);
      if(w!==surface.width){surface.width=w;surface.height=3*w/4}
      render(state,finish);
    }
  };
};
