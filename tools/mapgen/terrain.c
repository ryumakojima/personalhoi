/* 地図生成の重い計算。gcc -O3 -march=native -ffast-math -shared -fPIC terrain.c -o terrain.so -lm */
#include <stdint.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
static uint32_t rs = 1;
static inline float rnd(void){ rs ^= rs << 13; rs ^= rs >> 17; rs ^= rs << 5; return (rs >> 8) * (1.0f / 16777216.0f); }

/* 水滴による浸食。谷と尾根ができる */
void erode(float *h, const uint8_t *land, int W, int H, int n, int seed, float strength){
  rs = seed * 2654435761u + 7; const int R = 3; int bo[64]; float bw[64]; int nb = 0; float sw = 0;
  for (int y = -R; y <= R; y++) for (int x = -R; x <= R; x++){ float d = sqrtf(x*x+y*y); if (d < R){ bo[nb] = y*W+x; bw[nb] = R-d; sw += R-d; nb++; } }
  for (int i = 0; i < nb; i++) bw[i] /= sw;
  for (int k = 0; k < n; k++){
    float px = 4 + rnd()*(W-9), py = 4 + rnd()*(H-9); if (!land[(int)py*W+(int)px]) continue;
    float dx = 0, dy = 0, v = 1, water = 1, sed = 0;
    for (int s = 0; s < 70; s++){
      int x = px, y = py, i = y*W+x; float u = px-x, w = py-y;
      float a = h[i], b = h[i+1], c = h[i+W], d = h[i+W+1];
      float gx = (b-a)*(1-w)+(d-c)*w, gy = (c-a)*(1-u)+(d-b)*u, z = a*(1-u)*(1-w)+b*u*(1-w)+c*(1-u)*w+d*u*w;
      dx = dx*.06f - gx*.94f; dy = dy*.06f - gy*.94f; float l = sqrtf(dx*dx+dy*dy); if (l < 1e-9f) break; dx /= l; dy /= l;
      float nx = px+dx, ny = py+dy; if (nx < 4 || ny < 4 || nx > W-6 || ny > H-6) break;
      int X = nx, Y = ny, j = Y*W+X; float U = nx-X, V = ny-Y; float nz = h[j]*(1-U)*(1-V)+h[j+1]*U*(1-V)+h[j+W]*(1-U)*V+h[j+W+1]*U*V;
      float dz = nz - z, cap = fmaxf(-dz, .0006f)*v*water*7.0f*strength;
      if (sed > cap || dz > 0){ float dep = dz > 0 ? fminf(dz, sed) : (sed-cap)*.3f; sed -= dep; h[i] += dep*(1-u)*(1-w); h[i+1] += dep*u*(1-w); h[i+W] += dep*(1-u)*w; h[i+W+1] += dep*u*w; }
      else { float er = fminf((cap-sed)*.3f, -dz); for (int q = 0; q < nb; q++){ int t = i+bo[q]; h[t] -= er*bw[q]; } sed += er; }
      v = sqrtf(fmaxf(0, v*v - dz*40.0f)); water *= .985f; px = nx; py = ny; if (!land[j]) break;
    }
  }
}

/* 二分ヒープ */
typedef struct { float k; int v; } nd; static nd *hp; static int hn, hc;
static void push(float k, int v){ if (hn == hc){ hc = hc ? hc*2 : 1<<20; hp = realloc(hp, hc*sizeof(nd)); } int i = hn++; while (i){ int p = (i-1)>>1; if (hp[p].k <= k) break; hp[i] = hp[p]; i = p; } hp[i].k = k; hp[i].v = v; }
static nd pop(void){ nd r = hp[0], x = hp[--hn]; int i = 0; for (;;){ int c = 2*i+1; if (c >= hn) break; if (c+1 < hn && hp[c+1].k < hp[c].k) c++; if (hp[c].k >= x.k) break; hp[i] = hp[c]; i = c; } hp[i] = x; return r; }
static const int DX[8] = {1,-1,0,0,1,1,-1,-1}, DY[8] = {0,0,1,-1,1,-1,1,-1};

/* 窪地を埋めながら流れの向きと集水面積を求める */
void flow(const float *h, const uint8_t *land, int W, int H, float *acc, int *to){
  int N = W*H; float *f = malloc(N*sizeof(float)); uint8_t *done = calloc(N,1); int *ord = malloc(N*sizeof(int)); int no = 0; hn = 0;
  for (int i = 0; i < N; i++){ to[i] = -1; acc[i] = land[i] ? 1 : 0; f[i] = h[i]; }
  for (int y = 0; y < H; y++) for (int x = 0; x < W; x++){ int i = y*W+x; if (land[i]) continue; done[i] = 1; for (int d = 0; d < 8; d++){ int X = x+DX[d], Y = y+DY[d]; if (X<0||Y<0||X>=W||Y>=H) continue; int j = Y*W+X; if (land[j] && !done[j]){ done[j] = 1; to[j] = i; push(f[j], j); } } }
  while (hn){ nd a = pop(); int i = a.v, x = i%W, y = i/W; ord[no++] = i; for (int d = 0; d < 8; d++){ int X = x+DX[d], Y = y+DY[d]; if (X<0||Y<0||X>=W||Y>=H) continue; int j = Y*W+X; if (done[j]) continue; done[j] = 1; to[j] = i; if (f[j] <= f[i]) f[j] = f[i] + 1e-6f; push(f[j], j); } }
  for (int q = no-1; q >= 0; q--){ int i = ord[q]; if (to[i] >= 0) acc[to[i]] += acc[i]; }
  free(f); free(done); free(ord);
}

/* 種から広げて州に分ける。cost が高いところが境になりやすい */
void partition(const float *cost, const uint8_t *land, int W, int H, const int *sx, const int *sy, const float *sw, int n, int *lab){
  int N = W*H; float *D = malloc(N*sizeof(float)); for (int i = 0; i < N; i++){ D[i] = 1e30f; lab[i] = 0; } hn = 0;
  for (int k = 0; k < n; k++){ int i = sy[k]*W+sx[k]; D[i] = -sw[k]; lab[i] = k+1; push(D[i], i); }
  while (hn){ nd a = pop(); int i = a.v; if (a.k > D[i]) continue; int x = i%W, y = i/W; for (int d = 0; d < 8; d++){ int X = x+DX[d], Y = y+DY[d]; if (X<0||Y<0||X>=W||Y>=H) continue; int j = Y*W+X; if (!land[j]) continue; float k = a.k + (cost[i]+cost[j])*.5f*(d < 4 ? 1.f : 1.41421f); if (k < D[j]){ D[j] = k; lab[j] = lab[i]; push(k, j); } } }
  free(D);
}

/* 木を一本ずつ描く。dens=密度, type 0広葉 1針葉 2密林 */
void trees(uint8_t *img, const float *dens, const uint8_t *type, const float *shade, int W, int H, int n, int seed){
  rs = seed*747796405u + 11; static const float C[3][3] = {{84,100,62},{62,82,68},{62,90,54}};
  for (int k = 0; k < n; k++){
    int x = 4+rnd()*(W-9), y = 4+rnd()*(H-9), i = y*W+x; if (rnd() > dens[i]) continue; const float *c = C[type[i]]; float g = (.8f+.45f*rnd())*(.55f+.5f*shade[i]);
    int r = type[i] == 2 ? 2 : 1 + (rnd() < .45f);
    for (int b = -r; b <= r+1; b++) for (int a = -r; a <= r+1; a++){ float d = sqrtf(a*a+b*b); float sh = sqrtf((a-1.2f)*(a-1.2f)+(b-1.2f)*(b-1.2f)); uint8_t *p = img + 3*((y+b)*W+x+a);
      if (d <= r+.2f){ float l = g*(1.0f - .22f*(a+b)/(r+.5f)); for (int q = 0; q < 3; q++){ float v = c[q]*l; p[q] = v > 255 ? 255 : v < 0 ? 0 : v; } }
      else if (sh <= r+.3f) for (int q = 0; q < 3; q++) p[q] = p[q]*.72f; }
  }
}
