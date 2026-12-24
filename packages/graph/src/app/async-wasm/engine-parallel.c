// Copyright 2026 KrainovSD
// Parallel evolution of engine.c for the async-wasm experiment.
// Layout mirrors engine.c (same quadtree, same force math, d3-force semantics),
// but state is split into a Shared block (state arrays shared across workers)
// and private per-worker Ctx regions (two quadtrees + scratch + RNG state each).
// Phases are designed under "own-stripe" discipline: every worker writes only
// its own node stripe / delta rows, so no atomics are required in C — all
// synchronization lives in JS (Atomics barriers, see parallel-shared.ts).

#include <stddef.h>

typedef int i32;
typedef long long i64;
typedef unsigned int u32;
typedef unsigned char u8;

#define LEAF 1

#define WASM_EXPORT(name) __attribute__((export_name(name)))

extern unsigned char __heap_base;

static u32 heap_ptr = 0;

static u32 align16(u32 value) { return (value + 15u) & ~15u; }

static u32 memory_bytes(void) { return __builtin_wasm_memory_size(0) << 16; }

static void memory_ensure(u32 total) {
    const u32 cur = memory_bytes();
    if (total <= cur)
        return;
    u32 target = cur > 0u ? cur : 65536u;
    while (target < total)
        target += target;
    const u32 cur_pages = cur >> 16;
    const u32 want = (target - cur + 65535u) >> 16;
    if (__builtin_wasm_memory_grow(0, want) == cur_pages)
        return;
    const u32 min_pages = (total - cur + 65535u) >> 16;
    if (__builtin_wasm_memory_grow(0, min_pages) == cur_pages)
        return;
    __builtin_trap();
}

WASM_EXPORT("mem_init")
void mem_init(void) { heap_ptr = (u32)&__heap_base; }

/** Re-base the bump allocator (used by workers to carve private regions). */
WASM_EXPORT("mem_init_at")
void mem_init_at(u32 start) { heap_ptr = align16(start); }

WASM_EXPORT("wasm_alloc")
u32 wasm_alloc(u32 bytes) {
    const u32 aligned = align16(heap_ptr);
    memory_ensure(aligned + bytes);
    heap_ptr = aligned + bytes;
    return aligned;
}

static u32 lcg_next(u32 *s) {
    *s = 1664525u * (*s) + 1013904223u;
    return *s;
}

static double jiggle(u32 *s) {
    return ((double)lcg_next(s) / 4294967296.0 - 0.5) * 1e-6;
}

typedef struct {
    i32 root;
    double x0;
    double y0;
    double x1;
    double y1;
    i32 count;
    i32 cap;
    u8 *kind;
    i32 *kids;
    i32 *leafData;
    i32 *leafNext;
    double *qx;
    double *qy;
    double *qvalue;
    double *qr;
    double *scratchX;
    double *scratchY;
    i32 *visitIds;
    double *visitBounds;
    i32 *preIds;
    i32 *postIds;
} Quadtree;

static i32 quadtree_new_cell(Quadtree *t, u8 leaf, i32 data) {
    if (t->count >= t->cap)
        return -1;
    const i32 id = t->count;
    t->kind[id] = leaf;
    const i32 base = id * 4;
    t->kids[base] = -1;
    t->kids[base + 1] = -1;
    t->kids[base + 2] = -1;
    t->kids[base + 3] = -1;
    t->leafData[id] = data;
    t->leafNext[id] = -1;
    t->qx[id] = 0;
    t->qy[id] = 0;
    t->qvalue[id] = 0;
    t->qr[id] = 0;
    t->count = id + 1;
    return id;
}

static void quadtree_reset(Quadtree *t) {
    t->root = -1;
    t->x0 = __builtin_nan("");
    t->y0 = __builtin_nan("");
    t->x1 = __builtin_nan("");
    t->y1 = __builtin_nan("");
    t->count = 0;
}

static i32 quadtree_cover(Quadtree *t, double x, double y) {
    if (__builtin_isnan(x) || __builtin_isnan(y))
        return 1;

    double x0 = t->x0;
    double y0 = t->y0;
    double x1 = t->x1;
    double y1 = t->y1;

    if (__builtin_isnan(x0)) {
        x0 = __builtin_floor(x);
        x1 = x0 + 1.0;
        y0 = __builtin_floor(y);
        y1 = y0 + 1.0;
    } else {
        double z = x1 - x0;
        if (z == 0)
            z = 1.0;
        i32 node = t->root;
        i32 i = 0;
        while (x0 > x || x >= x1 || y0 > y || y >= y1) {
            i = ((y < y0 ? 1 : 0) << 1) | (x < x0 ? 1 : 0);
            const i32 parent = quadtree_new_cell(t, 0, -1);
            if (parent < 0)
                return 0;
            t->kids[parent * 4 + i] = node;
            node = parent;
            z *= 2.0;
            switch (i) {
            case 0:
                x1 = x0 + z;
                y1 = y0 + z;
                break;
            case 1:
                x0 = x1 - z;
                y1 = y0 + z;
                break;
            case 2:
                x1 = x0 + z;
                y0 = y1 - z;
                break;
            default:
                x0 = x1 - z;
                y0 = y1 - z;
                break;
            }
        }
        if (t->root >= 0 && t->kind[t->root] != LEAF)
            t->root = node;
    }

    t->x0 = x0;
    t->y0 = y0;
    t->x1 = x1;
    t->y1 = y1;
    return 1;
}

static void quadtree_add_point(Quadtree *t, double x, double y, i32 d,
                               const double *xs, const double *ys) {
    if (__builtin_isnan(x) || __builtin_isnan(y))
        return;

    const i32 root = t->root;
    const i32 leaf = quadtree_new_cell(t, LEAF, d);
    if (leaf < 0)
        return;
    double x0 = t->x0;
    double y0 = t->y0;
    double x1 = t->x1;
    double y1 = t->y1;

    if (root < 0) {
        t->root = leaf;
        return;
    }

    i32 node = root;
    i32 parent = -1;
    i32 i = 0;

    for (;;) {
        if (t->kind[node] == LEAF)
            break;
        const double xm = (x0 + x1) / 2.0;
        const double ym = (y0 + y1) / 2.0;
        const u8 right = x >= xm;
        if (right)
            x0 = xm;
        else
            x1 = xm;
        const u8 bottom = y >= ym;
        if (bottom)
            y0 = ym;
        else
            y1 = ym;
        parent = node;
        i = ((bottom ? 1 : 0) << 1) | (right ? 1 : 0);
        const i32 child = t->kids[node * 4 + i];
        if (child < 0) {
            t->kids[node * 4 + i] = leaf;
            return;
        }
        node = child;
    }

    const double xp = xs[t->leafData[node]];
    const double yp = ys[t->leafData[node]];
    if (x == xp && y == yp) {
        t->leafNext[leaf] = node;
        if (parent >= 0)
            t->kids[parent * 4 + i] = leaf;
        else
            t->root = leaf;
        return;
    }

    i32 j = 0;
    do {
        const i32 internal = quadtree_new_cell(t, 0, -1);
        if (internal < 0) {
            t->leafNext[leaf] = node;
            if (parent >= 0)
                t->kids[parent * 4 + i] = leaf;
            else
                t->root = leaf;
            return;
        }
        if (parent >= 0)
            t->kids[parent * 4 + i] = internal;
        else
            t->root = internal;
        parent = internal;
        const double xm = (x0 + x1) / 2.0;
        const double ym = (y0 + y1) / 2.0;
        const u8 right = x >= xm;
        if (right)
            x0 = xm;
        else
            x1 = xm;
        const u8 bottom = y >= ym;
        if (bottom)
            y0 = ym;
        else
            y1 = ym;
        i = ((bottom ? 1 : 0) << 1) | (right ? 1 : 0);
        j = ((yp >= ym ? 1 : 0) << 1) | (xp >= xm ? 1 : 0);
    } while (i == j);
    t->kids[parent * 4 + j] = node;
    t->kids[parent * 4 + i] = leaf;
}

WASM_EXPORT("quadtree_init")
void quadtree_init(Quadtree *t, i32 cap, u8 *kind, i32 *kids, i32 *leafData,
                   i32 *leafNext, double *qx, double *qy, double *qvalue,
                   double *qr, double *scratchX, double *scratchY,
                   i32 *visitIds, double *visitBounds, i32 *preIds,
                   i32 *postIds) {
    t->root = -1;
    t->x0 = __builtin_nan("");
    t->y0 = __builtin_nan("");
    t->x1 = __builtin_nan("");
    t->y1 = __builtin_nan("");
    t->count = 0;
    t->cap = cap;
    t->kind = kind;
    t->kids = kids;
    t->leafData = leafData;
    t->leafNext = leafNext;
    t->qx = qx;
    t->qy = qy;
    t->qvalue = qvalue;
    t->qr = qr;
    t->scratchX = scratchX;
    t->scratchY = scratchY;
    t->visitIds = visitIds;
    t->visitBounds = visitBounds;
    t->preIds = preIds;
    t->postIds = postIds;
}

WASM_EXPORT("quadtree_add_all")
void quadtree_add_all(Quadtree *t, i32 n, const double *xs, const double *ys) {
    double *xz = t->scratchX;
    double *yz = t->scratchY;
    double x0 = __builtin_inf();
    double y0 = __builtin_inf();
    double x1 = -__builtin_inf();
    double y1 = -__builtin_inf();

    for (i32 i = 0; i < n; ++i) {
        const double x = xs[i];
        const double y = ys[i];
        if (__builtin_isnan(x) || __builtin_isnan(y)) {
            xz[i] = __builtin_nan("");
            yz[i] = __builtin_nan("");
            continue;
        }
        xz[i] = x;
        yz[i] = y;
        if (x < x0)
            x0 = x;
        if (x > x1)
            x1 = x;
        if (y < y0)
            y0 = y;
        if (y > y1)
            y1 = y;
    }

    if (x0 > x1 || y0 > y1)
        return;

    if (!quadtree_cover(t, x0, y0) || !quadtree_cover(t, x1, y1)) {
        quadtree_reset(t);
        return;
    }

    for (i32 i = 0; i < n; ++i) {
        quadtree_add_point(t, xz[i], yz[i], i, xs, ys);
    }
}

WASM_EXPORT("quadtree_post_pass")
void quadtree_post_pass(Quadtree *t, i32 mode, const double *x, const double *y,
                        const double *strengths, const double *radii) {
    i32 sp = 0;
    i32 postCount = 0;
    if (t->root >= 0) {
        t->preIds[sp] = t->root;
        sp = 1;
    }
    while (sp > 0) {
        sp -= 1;
        const i32 id = t->preIds[sp];
        if (t->kind[id] != LEAF) {
            const i32 base = id * 4;
            for (i32 i = 0; i < 4; ++i) {
                const i32 child = t->kids[base + i];
                if (child >= 0) {
                    t->preIds[sp] = child;
                    sp += 1;
                }
            }
        }
        t->postIds[postCount] = id;
        postCount += 1;
    }
    for (i32 i = postCount - 1; i >= 0; --i) {
        const i32 quad = t->postIds[i];
        if (mode == 0) {
            double strength = 0;
            if (t->kind[quad] == LEAF) {
                const i32 data = t->leafData[quad];
                t->qx[quad] = x[data];
                t->qy[quad] = y[data];
                i32 q = quad;
                do {
                    strength += strengths[t->leafData[q]];
                    q = t->leafNext[q];
                } while (q >= 0);
            } else {
                double weight = 0;
                double ax = 0;
                double ay = 0;
                const i32 base = quad * 4;
                for (i32 k = 0; k < 4; ++k) {
                    const i32 q = t->kids[base + k];
                    if (q < 0)
                        continue;
                    const double c = __builtin_fabs(t->qvalue[q]);
                    if (c != 0) {
                        strength += t->qvalue[q];
                        weight += c;
                        ax += c * t->qx[q];
                        ay += c * t->qy[q];
                    }
                }
                t->qx[quad] = ax / weight;
                t->qy[quad] = ay / weight;
            }
            t->qvalue[quad] = strength;
        } else {
            if (t->kind[quad] == LEAF) {
                t->qr[quad] = radii[t->leafData[quad]];
                continue;
            }
            double r = 0;
            const i32 base = quad * 4;
            for (i32 k = 0; k < 4; ++k) {
                const i32 child = t->kids[base + k];
                if (child >= 0 && t->qr[child] > r)
                    r = t->qr[child];
            }
            t->qr[quad] = r;
        }
    }
}

/**
 * Shared state block: one allocation, JS builds typed views over it.
 * Field order is reported by shared_layout() — keep in sync with the TS list.
 * ctl is the JS barrier/control block (Int32Array):
 *   [0] TURN    tick counter (coordinator increments + notifies to start a tick)
 *   [1] PHASE   monotonic barrier counter (+K per barrier)
 *   [2] RUNNING 1 while compute workers keep looping
 *   [3] ABORT   set by a crashed worker; surfaced by the coordinator barrier
 *   [4..15]     spare
 */
typedef struct {
    i32 ctl[16];
    double alpha;
    double centerSx;
    double centerSy;
    i32 n;
    i32 m;
    i32 K;
    double *x;
    double *y;
    double *vx;
    double *vy;
    double *fx;
    double *fy;
    u32 *links;
    double *linkDistances;
    double *linkStrengths;
    double *linkBias;
    double *chargeStrengths;
    double *collideRadii;
    double *xz;
    double *xStrengths;
    double *yz;
    double *yStrengths;
    double *px; /* anticipated collide positions x+vx (coordinator) */
    double *py; /* anticipated collide positions y+vy */
    double chargeTheta;
    double chargeDistanceMin;
    double chargeDistanceMax;
    double collideStrength;
    i32 linkIterations;
    i32 collideIterations;
    u8 forces;
    u8 linkForce;
    u8 xForce;
    u8 yForce;
    u8 chargeForce;
    u8 centerForce;
    u8 collideForce;
} Shared;

typedef struct {
    Shared *s;
    i32 workerIndex;
    i32 stripeStart;
    i32 stripeEnd;
    i32 shardStart;
    i32 shardEnd;
    Quadtree manyBodyTree;
    Quadtree collideTree;
    u32 randomState;
} Ctx;

#define S_FIELD(name) offsetof(Shared, name)

WASM_EXPORT("shared_layout")
void shared_layout(i32 *out) {
    i32 i = 0;
    out[i++] = S_FIELD(ctl);
    out[i++] = S_FIELD(alpha);
    out[i++] = S_FIELD(centerSx);
    out[i++] = S_FIELD(centerSy);
    out[i++] = S_FIELD(n);
    out[i++] = S_FIELD(m);
    out[i++] = S_FIELD(K);
    out[i++] = S_FIELD(x);
    out[i++] = S_FIELD(y);
    out[i++] = S_FIELD(vx);
    out[i++] = S_FIELD(vy);
    out[i++] = S_FIELD(fx);
    out[i++] = S_FIELD(fy);
    out[i++] = S_FIELD(links);
    out[i++] = S_FIELD(linkDistances);
    out[i++] = S_FIELD(linkStrengths);
    out[i++] = S_FIELD(linkBias);
    out[i++] = S_FIELD(chargeStrengths);
    out[i++] = S_FIELD(collideRadii);
    out[i++] = S_FIELD(xz);
    out[i++] = S_FIELD(xStrengths);
    out[i++] = S_FIELD(yz);
    out[i++] = S_FIELD(yStrengths);
    out[i++] = S_FIELD(px);
    out[i++] = S_FIELD(py);
    out[i++] = S_FIELD(chargeTheta);
    out[i++] = S_FIELD(chargeDistanceMin);
    out[i++] = S_FIELD(chargeDistanceMax);
    out[i++] = S_FIELD(collideStrength);
    out[i++] = S_FIELD(linkIterations);
    out[i++] = S_FIELD(collideIterations);
    out[i++] = S_FIELD(forces);
    out[i++] = S_FIELD(linkForce);
    out[i++] = S_FIELD(xForce);
    out[i++] = S_FIELD(yForce);
    out[i++] = S_FIELD(chargeForce);
    out[i++] = S_FIELD(centerForce);
    out[i++] = S_FIELD(collideForce);
    out[i] = -1;
}

/* Region sub-allocator used to carve one wasm_alloc block deterministically
 * (plan() must predict the consumed size exactly, so use the same sequence). */
typedef struct {
    u8 *base;
    u32 used;
    u32 cap;
} Region;

static void *ralloc(Region *r, u32 bytes) {
    const u32 aligned = align16(r->used);
    if (aligned + bytes > r->cap)
        return 0;
    r->used = aligned + bytes;
    return r->base + aligned;
}

static u32 shared_calc_size(i32 n, i32 m, i32 K) {
    u32 total = align16((u32)sizeof(Shared));
    /* x..fy */
    total += align16((u32)(8 * n)) * 6u;
    /* links (u32 * 2m) */
    total += align16((u32)(8 * m));
    /* linkDistances/Strengths/Bias */
    total += align16((u32)(8 * m)) * 3u;
    /* chargeStrengths, collideRadii, xz, xStrengths, yz, yStrengths */
    total += align16((u32)(8 * n)) * 6u;
    /* px, py */
    total += align16((u32)(8 * n)) * 2u;
    return total + 64u;
}

static i32 tree_capacity(i32 n) {
    i32 cap = 64;
    const i32 target = n * 4;
    while (cap < target)
        cap *= 2;
    return cap;
}

/* Same component sequence as alloc_tree (101*cap + 16*n plus alignment). */
static u32 tree_bytes(i32 n) {
    const u32 cap = (u32)tree_capacity(n);
    const u32 nn = (u32)n;
    u32 total = align16(cap) + align16(16u * cap) + align16(4u * cap) * 2u +
                align16(8u * cap) * 4u + align16(8u * nn) * 2u +
                align16(4u * cap) * 3u + align16(32u * cap);
    return total + 128u;
}

static u32 private_calc_size(i32 n) {
    return align16((u32)sizeof(Ctx)) + tree_bytes(n) * 2u + 256u;
}

WASM_EXPORT("plan")
void plan(i32 n, i32 m, i32 K, i32 *out) {
    out[0] = (i32)&__heap_base;
    out[1] = (i32)shared_calc_size(n, m, K);
    out[2] = (i32)private_calc_size(n);
    const u32 total = out[0] + (u32)out[1] + (u32)K * (u32)out[2] + 65536u;
    out[3] = (i32)((total + 65535u) >> 16);
}

WASM_EXPORT("shared_new")
i32 shared_new(i32 n, i32 m, i32 K) {
    const u32 total = shared_calc_size(n, m, K);
    u8 *base = (u8 *)wasm_alloc(total);
    if (!base)
        return 0;
    Region r;
    r.base = base;
    r.used = 0;
    r.cap = total;
    Shared *s = (Shared *)ralloc(&r, (u32)sizeof(Shared));
    if (!s)
        return 0;
    s->x = (double *)ralloc(&r, (u32)(8 * n));
    s->y = (double *)ralloc(&r, (u32)(8 * n));
    s->vx = (double *)ralloc(&r, (u32)(8 * n));
    s->vy = (double *)ralloc(&r, (u32)(8 * n));
    s->fx = (double *)ralloc(&r, (u32)(8 * n));
    s->fy = (double *)ralloc(&r, (u32)(8 * n));
    s->links = (u32 *)ralloc(&r, (u32)(8 * m));
    s->linkDistances = (double *)ralloc(&r, (u32)(8 * m));
    s->linkStrengths = (double *)ralloc(&r, (u32)(8 * m));
    s->linkBias = (double *)ralloc(&r, (u32)(8 * m));
    s->chargeStrengths = (double *)ralloc(&r, (u32)(8 * n));
    s->collideRadii = (double *)ralloc(&r, (u32)(8 * n));
    s->xz = (double *)ralloc(&r, (u32)(8 * n));
    s->xStrengths = (double *)ralloc(&r, (u32)(8 * n));
    s->yz = (double *)ralloc(&r, (u32)(8 * n));
    s->yStrengths = (double *)ralloc(&r, (u32)(8 * n));
    s->px = (double *)ralloc(&r, (u32)(8 * n));
    s->py = (double *)ralloc(&r, (u32)(8 * n));
    if (!s->x || !s->links || !s->px || !s->py)
        return 0;
    for (i32 i = 0; i < 16; ++i)
        s->ctl[i] = 0;
    s->alpha = 1.0;
    s->centerSx = 0;
    s->centerSy = 0;
    s->n = n;
    s->m = m;
    s->K = K;
    for (i32 i = 0; i < n; ++i) {
        s->x[i] = __builtin_nan("");
        s->y[i] = __builtin_nan("");
        s->vx[i] = 0;
        s->vy[i] = 0;
        s->fx[i] = __builtin_nan("");
        s->fy[i] = __builtin_nan("");
        s->chargeStrengths[i] = __builtin_nan("");
        s->collideRadii[i] = 0;
        s->xz[i] = __builtin_nan("");
        s->xStrengths[i] = __builtin_nan("");
        s->yz[i] = __builtin_nan("");
        s->yStrengths[i] = __builtin_nan("");
        s->px[i] = __builtin_nan("");
        s->py[i] = __builtin_nan("");
    }
    for (i32 i = 0; i < m; ++i) {
        s->links[i * 2] = 0;
        s->links[i * 2 + 1] = 0;
        s->linkDistances[i] = __builtin_nan("");
        s->linkStrengths[i] = __builtin_nan("");
        s->linkBias[i] = __builtin_nan("");
    }
    s->chargeTheta = 1.1;
    s->chargeDistanceMin = 1.0;
    s->chargeDistanceMax = 800.0;
    s->collideStrength = 0.1;
    s->linkIterations = 1;
    s->collideIterations = 1;
    s->forces = 0;
    s->linkForce = 0;
    s->xForce = 0;
    s->yForce = 0;
    s->chargeForce = 0;
    s->centerForce = 0;
    s->collideForce = 0;
    return (i32)s;
}

static void alloc_tree(Quadtree *t, i32 cap, i32 n) {
    quadtree_init(
        t, cap, (u8 *)wasm_alloc((u32)cap), (i32 *)wasm_alloc((u32)(16 * cap)),
        (i32 *)wasm_alloc((u32)(4 * cap)), (i32 *)wasm_alloc((u32)(4 * cap)),
        (double *)wasm_alloc((u32)(8 * cap)),
        (double *)wasm_alloc((u32)(8 * cap)),
        (double *)wasm_alloc((u32)(8 * cap)),
        (double *)wasm_alloc((u32)(8 * cap)),
        (double *)wasm_alloc((u32)(8 * n)), (double *)wasm_alloc((u32)(8 * n)),
        (i32 *)wasm_alloc((u32)(4 * cap)),
        (double *)wasm_alloc((u32)(32 * cap)),
        (i32 *)wasm_alloc((u32)(4 * cap)), (i32 *)wasm_alloc((u32)(4 * cap)));
}

WASM_EXPORT("ctx_new")
i32 ctx_new(i32 sharedPtr, i32 workerIndex) {
    Shared *s = (Shared *)sharedPtr;
    const i32 n = s->n;
    const i32 m = s->m;
    const i32 K = s->K;
    Ctx *c = (Ctx *)wasm_alloc((u32)sizeof(Ctx));
    if (!c)
        return 0;
    c->s = s;
    c->workerIndex = workerIndex;
    c->stripeStart = (i32)((i64)n * (i64)workerIndex / (i64)K);
    c->stripeEnd = (i32)((i64)n * (i64)(workerIndex + 1) / (i64)K);
    c->shardStart = (i32)((i64)m * (i64)workerIndex / (i64)K);
    c->shardEnd = (i32)((i64)m * (i64)(workerIndex + 1) / (i64)K);
    /* Coordinator (worker 0) owns every RNG-consuming phase (link, collide run
     * only there), so its stream must match the single-threaded engine
     * (randomState = 1) exactly for jiggle parity. Other workers never consume
     * a deterministic stream — any distinct seed is fine. */
    c->randomState = workerIndex == 0 ? 1u : 0x9E3779B9u * (u32)(workerIndex + 1u) + 1u;
    alloc_tree(&c->manyBodyTree, tree_capacity(n), n);
    alloc_tree(&c->collideTree, tree_capacity(n), n);
    return (i32)c;
}

/**
 * Phase A: link force over ALL edges, applied sequentially straight into
 * vx/vy — exactly the reference apply_link (Gauss-Seidel) semantics. Only the
 * coordinator (workerIndex 0) executes the loop; the other participants return
 * immediately and meet it at the barrier. A batch (sharded, delta-row) split
 * was tried and rejected: Jacobi-style application accumulates multiples of
 * the correction on hub nodes and diverges where Gauss-Seidel converges.
 */
WASM_EXPORT("phase_link")
void phase_link(i32 ctxPtr) {
    Ctx *c = (Ctx *)ctxPtr;
    Shared *s = c->s;
    if (c->workerIndex != 0)
        return;
    if (!(s->forces && s->linkForce))
        return;
    const i32 m = s->m;
    const double alpha = s->alpha;
    const u32 *links = s->links;
    const double *x = s->x;
    const double *y = s->y;
    double *vx = s->vx;
    double *vy = s->vy;
    const double *distances = s->linkDistances;
    const double *strengths = s->linkStrengths;
    const double *bias = s->linkBias;
    u32 *rs = &c->randomState;
    for (i32 i = 0; i < m; ++i) {
        const i32 sIdx = (i32)links[i * 2];
        const i32 tIdx = (i32)links[i * 2 + 1];
        double dx = x[tIdx] + vx[tIdx] - x[sIdx] - vx[sIdx];
        double dy = y[tIdx] + vy[tIdx] - y[sIdx] - vy[sIdx];
        if (!(dx != 0 && dx == dx))
            dx = jiggle(rs);
        if (!(dy != 0 && dy == dy))
            dy = jiggle(rs);
        double l = __builtin_sqrt(dx * dx + dy * dy);
        l = ((l - distances[i]) / l) * alpha * strengths[i];
        dx *= l;
        dy *= l;
        double b = bias[i];
        vx[tIdx] -= dx * b;
        vy[tIdx] -= dy * b;
        b = 1 - b;
        vx[sIdx] += dx * b;
        vy[sIdx] += dy * b;
    }
}

/**
 * Phase B: x/y forces + Barnes-Hut charge for the worker's stripe.
 * Builds its OWN quadtree over shared x,y (duplicated work, no sync needed)
 * and writes vx/vy only for its stripe.
 */
WASM_EXPORT("phase_xy_charge")
void phase_xy_charge(i32 ctxPtr) {
    Ctx *c = (Ctx *)ctxPtr;
    Shared *s = c->s;
    if (!s->forces)
        return;
    const double alpha = s->alpha;
    if (s->xForce) {
        double *vx = s->vx;
        const double *x = s->x;
        const double *xz = s->xz;
        const double *strengths = s->xStrengths;
        for (i32 i = c->stripeStart; i < c->stripeEnd; ++i) {
            vx[i] += (xz[i] - x[i]) * strengths[i] * alpha;
        }
    }
    if (s->yForce) {
        double *vy = s->vy;
        const double *y = s->y;
        const double *yz = s->yz;
        const double *strengths = s->yStrengths;
        for (i32 i = c->stripeStart; i < c->stripeEnd; ++i) {
            vy[i] += (yz[i] - y[i]) * strengths[i] * alpha;
        }
    }
    if (!s->chargeForce)
        return;

    double *x = s->x;
    double *y = s->y;
    double *vx = s->vx;
    double *vy = s->vy;
    const double *strengths = s->chargeStrengths;
    u32 *rs = &c->randomState;
    const double theta2 = s->chargeTheta * s->chargeTheta;
    const double distanceMin2 = s->chargeDistanceMin * s->chargeDistanceMin;
    const double distanceMax =
        (s->chargeDistanceMax == s->chargeDistanceMax && s->chargeDistanceMax != 0)
            ? s->chargeDistanceMax
            : (1.0 / 0.0);
    const double distanceMax2 = distanceMax * distanceMax;

    Quadtree *t = &c->manyBodyTree;
    u8 *kind = t->kind;
    i32 *kids = t->kids;
    i32 *leafData = t->leafData;
    i32 *leafNext = t->leafNext;
    double *qx = t->qx;
    double *qy = t->qy;
    double *qvalue = t->qvalue;
    i32 *ids = t->visitIds;
    double *bounds = t->visitBounds;

    quadtree_reset(t);
    quadtree_add_all(t, s->n, x, y);
    quadtree_post_pass(t, 0, x, y, strengths, 0);
    const i32 root = t->root;

    for (i32 node = c->stripeStart; node < c->stripeEnd; ++node) {
        const double nx = x[node];
        const double ny = y[node];
        i32 sp = 0;
        if (root >= 0) {
            ids[0] = root;
            bounds[0] = t->x0;
            bounds[1] = t->y0;
            bounds[2] = t->x1;
            bounds[3] = t->y1;
            sp = 1;
        }
        while (sp > 0) {
            sp -= 1;
            const i32 quad = ids[sp];
            const i32 b = sp * 4;
            const double x0 = bounds[b];
            const double y0 = bounds[b + 1];
            const double x1 = bounds[b + 2];
            const double y1 = bounds[b + 3];
            if (!(qvalue[quad] != 0))
                continue;
            if (distanceMax2 < (1.0 / 0.0)) {
                const double ndx = nx < x0 ? x0 - nx : (nx > x1 ? nx - x1 : 0);
                const double ndy = ny < y0 ? y0 - ny : (ny > y1 ? ny - y1 : 0);
                if (ndx * ndx + ndy * ndy >= distanceMax2)
                    continue;
            }

            double dx = qx[quad] - nx;
            double dy = qy[quad] - ny;
            const double w = x1 - x0;
            double l = dx * dx + dy * dy;

            if ((w * w) / theta2 < l) {
                if (l < distanceMax2) {
                    if (dx == 0) {
                        dx = jiggle(rs);
                        l += dx * dx;
                    }
                    if (dy == 0) {
                        dy = jiggle(rs);
                        l += dy * dy;
                    }
                    if (l < distanceMin2)
                        l = __builtin_sqrt(distanceMin2 * l);
                    vx[node] += (dx * qvalue[quad] * alpha) / l;
                    vy[node] += (dy * qvalue[quad] * alpha) / l;
                }
                continue;
            }

            if (kind[quad] == LEAF) {
                if (l < distanceMax2) {
                    const i32 data = leafData[quad];
                    if (data != node || leafNext[quad] >= 0) {
                        if (dx == 0) {
                            dx = jiggle(rs);
                            l += dx * dx;
                        }
                        if (dy == 0) {
                            dy = jiggle(rs);
                            l += dy * dy;
                        }
                        if (l < distanceMin2)
                            l = __builtin_sqrt(distanceMin2 * l);
                    }
                    i32 q = quad;
                    while (q >= 0) {
                        const i32 d = leafData[q];
                        if (d != node) {
                            const double wq = (strengths[d] * alpha) / l;
                            vx[node] += dx * wq;
                            vy[node] += dy * wq;
                        }
                        q = leafNext[q];
                    }
                }
                continue;
            }

            const double xm = (x0 + x1) / 2.0;
            const double ym = (y0 + y1) / 2.0;
            const i32 base = quad * 4;
            i32 child = kids[base + 3];
            if (child >= 0) {
                ids[sp] = child;
                bounds[sp * 4] = xm;
                bounds[sp * 4 + 1] = ym;
                bounds[sp * 4 + 2] = x1;
                bounds[sp * 4 + 3] = y1;
                sp += 1;
            }
            child = kids[base + 2];
            if (child >= 0) {
                ids[sp] = child;
                bounds[sp * 4] = x0;
                bounds[sp * 4 + 1] = ym;
                bounds[sp * 4 + 2] = xm;
                bounds[sp * 4 + 3] = y1;
                sp += 1;
            }
            child = kids[base + 1];
            if (child >= 0) {
                ids[sp] = child;
                bounds[sp * 4] = xm;
                bounds[sp * 4 + 1] = y0;
                bounds[sp * 4 + 2] = x1;
                bounds[sp * 4 + 3] = ym;
                sp += 1;
            }
            child = kids[base + 0];
            if (child >= 0) {
                ids[sp] = child;
                bounds[sp * 4] = x0;
                bounds[sp * 4 + 1] = y0;
                bounds[sp * 4 + 2] = xm;
                bounds[sp * 4 + 3] = ym;
                sp += 1;
            }
        }
    }
}

/**
 * Phase C: center translation of the worker's stripe — matches the reference
 * order (positions shift BEFORE collide; pinned nodes are shifted too and
 * restored by integrate, exactly like engine.c apply_center + integrate).
 */
WASM_EXPORT("phase_center")
void phase_center(i32 ctxPtr) {
    Ctx *c = (Ctx *)ctxPtr;
    Shared *s = c->s;
    if (!(s->forces && s->centerForce))
        return;
    double *x = s->x;
    double *y = s->y;
    const double sx = s->centerSx;
    const double sy = s->centerSy;
    for (i32 i = c->stripeStart; i < c->stripeEnd; ++i) {
        x[i] -= sx;
        y[i] -= sy;
    }
}

/**
 * Phase C': integrate the worker's stripe AFTER collide — corrections land in
 * the same tick, like engine.c: vx *= 0.6; x += vx; pinned nodes reset.
 */
WASM_EXPORT("phase_integrate")
void phase_integrate(i32 ctxPtr) {
    Ctx *c = (Ctx *)ctxPtr;
    Shared *s = c->s;
    double *x = s->x;
    double *y = s->y;
    double *vx = s->vx;
    double *vy = s->vy;
    const double *fx = s->fx;
    const double *fy = s->fy;
    const double decay = 0.6;
    for (i32 i = c->stripeStart; i < c->stripeEnd; ++i) {
        const double fix = fx[i];
        const double fiy = fy[i];
        if (__builtin_isnan(fix)) {
            vx[i] *= decay;
            x[i] += vx[i];
        } else {
            x[i] = fix;
            vx[i] = 0;
        }
        if (__builtin_isnan(fiy)) {
            vy[i] *= decay;
            y[i] += vy[i];
        } else {
            y[i] = fiy;
            vy[i] = 0;
        }
    }
}

/** Re-snapshot own stripe (used between collide iterations). */
/**
 * Phase D: collision pass — coordinator-only, bit-exact copy of the
 * reference apply_collide. A sharded split was tried and rejected: the
 * reference reads live vx[data] of nodes already corrected earlier in the
 * same pass (Gauss-Seidel), a snapshot-based parallel walk diverges.
 * RNG note: jiggles consume the coordinator stream seeded to match the
 * reference engine.
 */
WASM_EXPORT("phase_collide")
void phase_collide(i32 ctxPtr) {
    Ctx *c = (Ctx *)ctxPtr;
    Shared *s = c->s;
    if (c->workerIndex != 0)
        return;
    if (!(s->forces && s->collideForce))
        return;
    const i32 n = s->n;
    const i32 iterations = s->collideIterations;
    const double *x = s->x;
    const double *y = s->y;
    double *vx = s->vx;
    double *vy = s->vy;
    double *px = s->px;
    double *py = s->py;
    const double *radii = s->collideRadii;
    u32 *rs = &c->randomState;
    const double strength = s->collideStrength;

    Quadtree *t = &c->collideTree;
    u8 *kind = t->kind;
    i32 *kids = t->kids;
    i32 *leafData = t->leafData;
    double *qr = t->qr;
    i32 *ids = t->visitIds;
    double *bounds = t->visitBounds;

    for (i32 k = 0; k < iterations; ++k) {
        /* Anticipated positions for this pass (reference builds the tree
         * over x+vx in quadtree_add_all_anticipated). */
        for (i32 i = 0; i < n; ++i) {
            px[i] = x[i] + vx[i];
            py[i] = y[i] + vy[i];
        }
        quadtree_reset(t);
        quadtree_add_all(t, n, px, py);
        quadtree_post_pass(t, 1, 0, 0, 0, radii);
        const i32 root = t->root;

        for (i32 node = 0; node < n; ++node) {
            const double ri = radii[node];
            const double ri2 = ri * ri;
            const double xi = x[node] + vx[node];
            const double yi = y[node] + vy[node];
            i32 sp = 0;
            if (root >= 0) {
                ids[0] = root;
                bounds[0] = t->x0;
                bounds[1] = t->y0;
                bounds[2] = t->x1;
                bounds[3] = t->y1;
                sp = 1;
            }
            while (sp > 0) {
                sp -= 1;
                const i32 quad = ids[sp];
                const i32 b = sp * 4;
                const double x0 = bounds[b];
                const double y0 = bounds[b + 1];
                const double x1 = bounds[b + 2];
                const double y1 = bounds[b + 3];
                if (kind[quad] == LEAF) {
                    const i32 data = leafData[quad];
                    double rj = qr[quad];
                    double r = ri + rj;
                    if (data > node) {
                        double dx = xi - x[data] - vx[data];
                        double dy = yi - y[data] - vy[data];
                        double l = dx * dx + dy * dy;
                        if (l < r * r) {
                            if (dx == 0) {
                                dx = jiggle(rs);
                                l += dx * dx;
                            }
                            if (dy == 0) {
                                dy = jiggle(rs);
                                l += dy * dy;
                            }
                            const double sl = __builtin_sqrt(l);
                            l = ((r - sl) / sl) * strength;
                            dx *= l;
                            dy *= l;
                            rj *= rj;
                            r = rj / (ri2 + rj);
                            vx[node] += dx * r;
                            vy[node] += dy * r;
                            r = 1 - r;
                            vx[data] -= dx * r;
                            vy[data] -= dy * r;
                        }
                    }
                    continue;
                }
                const double r = ri + qr[quad];
                if (x0 > xi + r || x1 < xi - r || y0 > yi + r || y1 < yi - r)
                    continue;
                const double xm = (x0 + x1) / 2.0;
                const double ym = (y0 + y1) / 2.0;
                const i32 base = quad * 4;
                i32 child = kids[base + 3];
                if (child >= 0) {
                    ids[sp] = child;
                    bounds[sp * 4] = xm;
                    bounds[sp * 4 + 1] = ym;
                    bounds[sp * 4 + 2] = x1;
                    bounds[sp * 4 + 3] = y1;
                    sp += 1;
                }
                child = kids[base + 2];
                if (child >= 0) {
                    ids[sp] = child;
                    bounds[sp * 4] = x0;
                    bounds[sp * 4 + 1] = ym;
                    bounds[sp * 4 + 2] = xm;
                    bounds[sp * 4 + 3] = y1;
                    sp += 1;
                }
                child = kids[base + 1];
                if (child >= 0) {
                    ids[sp] = child;
                    bounds[sp * 4] = xm;
                    bounds[sp * 4 + 1] = y0;
                    bounds[sp * 4 + 2] = x1;
                    bounds[sp * 4 + 3] = ym;
                    sp += 1;
                }
                child = kids[base + 0];
                if (child >= 0) {
                    ids[sp] = child;
                    bounds[sp * 4] = x0;
                    bounds[sp * 4 + 1] = y0;
                    bounds[sp * 4 + 2] = xm;
                    bounds[sp * 4 + 3] = ym;
                    sp += 1;
                }
            }
        }
    }
}
