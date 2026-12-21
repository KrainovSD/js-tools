// Copyright 2026 KrainovSD
#include <stddef.h>

typedef int i32;
typedef unsigned int u32;
typedef unsigned char u8;

#define LEAF 1

#define WASM_EXPORT(name) __attribute__((export_name(name)))

extern unsigned char __heap_base;

static u32 heap_ptr = 0;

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

WASM_EXPORT("wasm_alloc")
u32 wasm_alloc(u32 bytes) {
    const u32 aligned = (heap_ptr + 15u) & ~15u;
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

WASM_EXPORT("quadtree_add_all_anticipated")
void quadtree_add_all_anticipated(Quadtree *t, i32 n, const double *xs,
                                  const double *ys, const double *vxs,
                                  const double *vys) {
    double *xz = t->scratchX;
    double *yz = t->scratchY;
    double x0 = __builtin_inf();
    double y0 = __builtin_inf();
    double x1 = -__builtin_inf();
    double y1 = -__builtin_inf();

    for (i32 i = 0; i < n; ++i) {
        const double x = xs[i] + vxs[i];
        const double y = ys[i] + vys[i];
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
        quadtree_add_point(t, xz[i], yz[i], i, xz, yz);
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

typedef struct {
    i32 n;
    i32 m;
    double *x;
    double *y;
    double *vx;
    double *vy;
    double *fx;
    double *fy;
    const u32 *links;
    const double *linkDistances;
    const double *linkStrengths;
    const double *linkBias;
    const double *chargeStrengths;
    const double *collideRadii;
    const double *xz;
    const double *xStrengths;
    const double *yz;
    const double *yStrengths;
    double alpha;
    double alphaMin;
    double alphaDecay;
    double alphaTarget;
    i32 linkIterations;
    double chargeTheta;
    double chargeDistanceMin;
    double chargeDistanceMax;
    double centerX;
    double centerY;
    double centerStrength;
    double collideStrength;
    i32 collideIterations;
    u8 forces;
    u8 linkForce;
    u8 xForce;
    u8 yForce;
    u8 chargeForce;
    u8 centerForce;
    u8 collideForce;
    Quadtree *manyBodyTree;
    Quadtree *collideTree;
    u32 randomState;
} Params;

#define P_FIELD(name) offsetof(Params, name)
#define Q_FIELD(name) offsetof(Quadtree, name)

WASM_EXPORT("layout")
void layout(i32 *out) {
    i32 i = 0;
    out[i++] = P_FIELD(n);
    out[i++] = P_FIELD(m);
    out[i++] = P_FIELD(x);
    out[i++] = P_FIELD(y);
    out[i++] = P_FIELD(vx);
    out[i++] = P_FIELD(vy);
    out[i++] = P_FIELD(fx);
    out[i++] = P_FIELD(fy);
    out[i++] = P_FIELD(links);
    out[i++] = P_FIELD(linkDistances);
    out[i++] = P_FIELD(linkStrengths);
    out[i++] = P_FIELD(linkBias);
    out[i++] = P_FIELD(chargeStrengths);
    out[i++] = P_FIELD(collideRadii);
    out[i++] = P_FIELD(xz);
    out[i++] = P_FIELD(xStrengths);
    out[i++] = P_FIELD(yz);
    out[i++] = P_FIELD(yStrengths);
    out[i++] = P_FIELD(alpha);
    out[i++] = P_FIELD(alphaMin);
    out[i++] = P_FIELD(alphaDecay);
    out[i++] = P_FIELD(alphaTarget);
    out[i++] = P_FIELD(linkIterations);
    out[i++] = P_FIELD(chargeTheta);
    out[i++] = P_FIELD(chargeDistanceMin);
    out[i++] = P_FIELD(chargeDistanceMax);
    out[i++] = P_FIELD(centerX);
    out[i++] = P_FIELD(centerY);
    out[i++] = P_FIELD(centerStrength);
    out[i++] = P_FIELD(collideStrength);
    out[i++] = P_FIELD(collideIterations);
    out[i++] = P_FIELD(forces);
    out[i++] = P_FIELD(linkForce);
    out[i++] = P_FIELD(xForce);
    out[i++] = P_FIELD(yForce);
    out[i++] = P_FIELD(chargeForce);
    out[i++] = P_FIELD(centerForce);
    out[i++] = P_FIELD(collideForce);
    out[i++] = P_FIELD(manyBodyTree);
    out[i++] = P_FIELD(collideTree);
    out[i++] = P_FIELD(randomState);
    out[i++] = Q_FIELD(root);
    out[i++] = Q_FIELD(x0);
    out[i++] = Q_FIELD(y0);
    out[i++] = Q_FIELD(x1);
    out[i++] = Q_FIELD(y1);
    out[i++] = Q_FIELD(count);
    out[i++] = Q_FIELD(cap);
    out[i++] = Q_FIELD(kind);
    out[i++] = Q_FIELD(kids);
    out[i++] = Q_FIELD(leafData);
    out[i++] = Q_FIELD(leafNext);
    out[i++] = Q_FIELD(qx);
    out[i++] = Q_FIELD(qy);
    out[i++] = Q_FIELD(qvalue);
    out[i++] = Q_FIELD(qr);
    out[i++] = Q_FIELD(scratchX);
    out[i++] = Q_FIELD(scratchY);
    out[i++] = Q_FIELD(visitIds);
    out[i++] = Q_FIELD(visitBounds);
    out[i++] = Q_FIELD(preIds);
    out[i++] = Q_FIELD(postIds);
    out[i] = -1;
}

static i32 tree_capacity(i32 n) {
    i32 cap = 64;
    const i32 target = n * 4;
    while (cap < target)
        cap *= 2;
    return cap;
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

WASM_EXPORT("scene_new")
i32 scene_new(i32 n, i32 m) {
    const i32 cap = tree_capacity(n);
    Params *p = (Params *)wasm_alloc(sizeof(Params));
    p->n = n;
    p->m = m;
    p->x = (double *)wasm_alloc((u32)(8 * n));
    p->y = (double *)wasm_alloc((u32)(8 * n));
    p->vx = (double *)wasm_alloc((u32)(8 * n));
    p->vy = (double *)wasm_alloc((u32)(8 * n));
    p->fx = (double *)wasm_alloc((u32)(8 * n));
    p->fy = (double *)wasm_alloc((u32)(8 * n));
    p->links = (const u32 *)wasm_alloc((u32)(8 * m));
    double *linkDistances = (double *)wasm_alloc((u32)(8 * m));
    double *linkStrengths = (double *)wasm_alloc((u32)(8 * m));
    double *linkBias = (double *)wasm_alloc((u32)(8 * m));
    double *chargeStrengths = (double *)wasm_alloc((u32)(8 * n));
    double *collideRadii = (double *)wasm_alloc((u32)(8 * n));
    double *xz = (double *)wasm_alloc((u32)(8 * n));
    double *xStrengths = (double *)wasm_alloc((u32)(8 * n));
    double *yz = (double *)wasm_alloc((u32)(8 * n));
    double *yStrengths = (double *)wasm_alloc((u32)(8 * n));
    p->linkDistances = linkDistances;
    p->linkStrengths = linkStrengths;
    p->linkBias = linkBias;
    p->chargeStrengths = chargeStrengths;
    p->collideRadii = collideRadii;
    p->xz = xz;
    p->xStrengths = xStrengths;
    p->yz = yz;
    p->yStrengths = yStrengths;
    p->manyBodyTree = (Quadtree *)wasm_alloc(sizeof(Quadtree));
    p->collideTree = (Quadtree *)wasm_alloc(sizeof(Quadtree));
    alloc_tree(p->manyBodyTree, cap, n);
    alloc_tree(p->collideTree, cap, n);

    for (i32 i = 0; i < n; ++i) {
        p->x[i] = __builtin_nan("");
        p->y[i] = __builtin_nan("");
        p->vx[i] = 0;
        p->vy[i] = 0;
        p->fx[i] = __builtin_nan("");
        p->fy[i] = __builtin_nan("");
        chargeStrengths[i] = __builtin_nan("");
        collideRadii[i] = 0;
        xz[i] = __builtin_nan("");
        xStrengths[i] = __builtin_nan("");
        yz[i] = __builtin_nan("");
        yStrengths[i] = __builtin_nan("");
    }
    for (i32 i = 0; i < m; ++i) {
        linkDistances[i] = __builtin_nan("");
        linkStrengths[i] = __builtin_nan("");
        linkBias[i] = __builtin_nan("");
    }

    p->alpha = 1.0;
    p->randomState = 1u;
    return (i32)p;
}

static void apply_link(Params *p, double alpha) {
    const i32 m = p->m;
    double *x = p->x;
    double *y = p->y;
    double *vx = p->vx;
    double *vy = p->vy;
    const u32 *links = p->links;
    const double *distances = p->linkDistances;
    const double *strengths = p->linkStrengths;
    const double *bias = p->linkBias;
    u32 *rs = &p->randomState;
    for (i32 k = 0; k < p->linkIterations; ++k) {
        for (i32 i = 0; i < m; ++i) {
            const i32 s = (i32)links[i * 2];
            const i32 t = (i32)links[i * 2 + 1];
            double dx = x[t] + vx[t] - x[s] - vx[s];
            double dy = y[t] + vy[t] - y[s] - vy[s];
            if (!(dx != 0 && dx == dx))
                dx = jiggle(rs);
            if (!(dy != 0 && dy == dy))
                dy = jiggle(rs);
            double l = __builtin_sqrt(dx * dx + dy * dy);
            l = ((l - distances[i]) / l) * alpha * strengths[i];
            dx *= l;
            dy *= l;
            double b = bias[i];
            vx[t] -= dx * b;
            vy[t] -= dy * b;
            b = 1 - b;
            vx[s] += dx * b;
            vy[s] += dy * b;
        }
    }
}

static void apply_x(Params *p, double alpha) {
    const i32 n = p->n;
    double *x = p->x;
    double *vx = p->vx;
    const double *xz = p->xz;
    const double *strengths = p->xStrengths;
    for (i32 i = 0; i < n; ++i) {
        vx[i] += (xz[i] - x[i]) * strengths[i] * alpha;
    }
}

static void apply_y(Params *p, double alpha) {
    const i32 n = p->n;
    double *y = p->y;
    double *vy = p->vy;
    const double *yz = p->yz;
    const double *strengths = p->yStrengths;
    for (i32 i = 0; i < n; ++i) {
        vy[i] += (yz[i] - y[i]) * strengths[i] * alpha;
    }
}

static void apply_center(Params *p) {
    const i32 n = p->n;
    double *x = p->x;
    double *y = p->y;
    double sx = 0;
    double sy = 0;
    for (i32 i = 0; i < n; ++i) {
        sx += x[i];
        sy += y[i];
    }
    sx = (sx / n - p->centerX) * p->centerStrength;
    sy = (sy / n - p->centerY) * p->centerStrength;
    for (i32 i = 0; i < n; ++i) {
        x[i] -= sx;
        y[i] -= sy;
    }
}

static void apply_many_body(Params *p, double alpha) {
    const i32 n = p->n;
    double *x = p->x;
    double *y = p->y;
    double *vx = p->vx;
    double *vy = p->vy;
    const double *strengths = p->chargeStrengths;
    u32 *rs = &p->randomState;
    const double theta2 = p->chargeTheta * p->chargeTheta;
    const double distanceMin2 = p->chargeDistanceMin * p->chargeDistanceMin;
    const double distanceMax = (p->chargeDistanceMax == p->chargeDistanceMax &&
                                p->chargeDistanceMax != 0)
                                   ? p->chargeDistanceMax
                                   : (1.0 / 0.0);
    const double distanceMax2 = distanceMax * distanceMax;

    Quadtree *t = p->manyBodyTree;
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
    quadtree_add_all(t, n, x, y);
    quadtree_post_pass(t, 0, x, y, strengths, 0);
    const i32 root = t->root;

    for (i32 node = 0; node < n; ++node) {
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

static void apply_collide(Params *p) {
    const i32 n = p->n;
    double *x = p->x;
    double *y = p->y;
    double *vx = p->vx;
    double *vy = p->vy;
    const double *radii = p->collideRadii;
    u32 *rs = &p->randomState;
    const double strength = p->collideStrength;
    const i32 iterations = p->collideIterations;

    Quadtree *t = p->collideTree;
    u8 *kind = t->kind;
    i32 *kids = t->kids;
    i32 *leafData = t->leafData;
    double *qr = t->qr;
    i32 *ids = t->visitIds;
    double *bounds = t->visitBounds;

    for (i32 k = 0; k < iterations; ++k) {
        quadtree_reset(t);
        quadtree_add_all_anticipated(t, n, x, y, vx, vy);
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

WASM_EXPORT("force_tick")
double force_tick(Params *p) {
    p->alpha += (p->alphaTarget - p->alpha) * p->alphaDecay;
    const double alpha = p->alpha;

    if (p->forces && p->linkForce)
        apply_link(p, alpha);
    if (p->forces && p->xForce)
        apply_x(p, alpha);
    if (p->forces && p->yForce)
        apply_y(p, alpha);
    if (p->forces && p->chargeForce)
        apply_many_body(p, alpha);
    if (p->forces && p->centerForce)
        apply_center(p);
    if (p->forces && p->collideForce)
        apply_collide(p);

    const i32 n = p->n;
    double *x = p->x;
    double *y = p->y;
    double *vx = p->vx;
    double *vy = p->vy;
    double *fx = p->fx;
    double *fy = p->fy;
    const double decay = 0.6;
    for (i32 i = 0; i < n; ++i) {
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
    return p->alpha;
}
