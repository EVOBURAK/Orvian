//! Durak sıralama (`src/routing/matrix.ts` `bestStopOrder`): 0 başlangıç, `finish` sabit son, aradakiler serbest.
//! ≤ 8 durak: bütün sıralar (dal-sınır budamasıyla), fazlası: en yakın komşu + 2-opt. JS ile aynı sıra ve eşitlik kuralları.

/// `cost`: n×n süre matrisi (satır = nereden). `middle`: ara noktaların matris indeksleri.
pub fn best_stop_order(cost: &[f64], n: usize, middle: &[usize], finish: Option<usize>) -> Vec<usize> {
    let c = |from: usize, to: usize| cost[from * n + to];
    let total = |order: &[usize]| {
        let mut sum = 0.0;
        let mut previous = 0;
        for &index in order {
            sum += c(previous, index);
            previous = index;
        }
        match finish { Some(f) => sum + c(previous, f), None => sum }
    };
    if middle.len() < 2 {
        return middle.to_vec();
    }
    if middle.len() <= 8 {
        struct Walk<'a, F: Fn(usize, usize) -> f64> {
            c: F,
            middle: &'a [usize],
            finish: Option<usize>,
            used: Vec<bool>,
            current: Vec<usize>,
            best: Vec<usize>,
            best_cost: f64,
        }
        impl<F: Fn(usize, usize) -> f64> Walk<'_, F> {
            fn walk(&mut self, previous: usize, sum: f64) {
                if sum >= self.best_cost { return; }
                if self.current.len() == self.middle.len() {
                    let full = match self.finish { Some(f) => sum + (self.c)(previous, f), None => sum };
                    if full < self.best_cost {
                        self.best_cost = full;
                        self.best.clone_from(&self.current);
                    }
                    return;
                }
                for i in 0..self.middle.len() {
                    if self.used[i] { continue; }
                    self.used[i] = true;
                    let next = self.middle[i];
                    self.current.push(next);
                    let step = (self.c)(previous, next);
                    self.walk(next, sum + step);
                    self.current.pop();
                    self.used[i] = false;
                }
            }
        }
        let mut walk = Walk {
            c,
            middle,
            finish,
            used: vec![false; middle.len()],
            current: Vec::with_capacity(middle.len()),
            best: middle.to_vec(),
            best_cost: total(middle),
        };
        walk.walk(0, 0.0);
        return walk.best;
    }
    // En yakın komşu (eşitlikte listede önce gelen), sonra 2-opt.
    let mut order = Vec::with_capacity(middle.len());
    let mut left = middle.to_vec();
    let mut previous = 0;
    while !left.is_empty() {
        let mut pick = 0;
        for i in 1..left.len() {
            if c(previous, left[i]) < c(previous, left[pick]) { pick = i; }
        }
        let next = left.remove(pick);
        order.push(next);
        previous = next;
    }
    let mut next = order.clone();
    let mut improved = true;
    let mut guard = 0;
    while improved && guard < 60 {
        improved = false;
        for i in 0..order.len() - 1 {
            for k in i + 1..order.len() {
                next.copy_from_slice(&order);
                next[i..=k].reverse();
                if total(&next) + 1.0 < total(&order) {
                    order.copy_from_slice(&next);
                    improved = true;
                }
            }
        }
        guard += 1;
    }
    order
}

/// Açık yol 2-opt (gün planı, `src/services/dayPlanner.ts`): 0 başlangıç sabit, dönüş yok. `order` yerinde kısaltılır;
/// yeni sıra ancak `min_gain`'den fazla kısaysa alınır, en çok `max_passes` tur.
pub fn improve_open_path(cost: &[f64], n: usize, order: &mut [usize], min_gain: f64, max_passes: usize) {
    let c = |from: usize, to: usize| cost[from * n + to];
    let total = |list: &[usize]| {
        let mut sum = 0.0;
        let mut previous = 0;
        for &index in list {
            sum += c(previous, index);
            previous = index;
        }
        sum
    };
    if order.len() < 2 {
        return;
    }
    let mut next = order.to_vec();
    let mut improved = true;
    let mut guard = 0;
    while improved && guard < max_passes {
        improved = false;
        for i in 0..order.len() - 1 {
            for k in i + 1..order.len() {
                next.copy_from_slice(order);
                next[i..=k].reverse();
                if total(&next) + min_gain < total(order) {
                    order.copy_from_slice(&next);
                    improved = true;
                }
            }
        }
        guard += 1;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn acik_yol_2opt() {
        // Doğru üstünde 0 … 4; karışık sıra 3,1,4,2 → 1,2,3,4.
        let n = 5;
        let cost: Vec<f64> = (0..n * n).map(|i| ((i / n) as f64 - (i % n) as f64).abs()).collect();
        let mut order = [3, 1, 4, 2];
        improve_open_path(&cost, n, &mut order, 0.01, 50);
        assert_eq!(order, [1, 2, 3, 4]);
    }

    #[test]
    fn dogru_sira() {
        // Bir doğru üstünde 0 … 5; duraklar karışık verilir, en iyi sıra 1,2,3,4 (5 varış).
        let n = 6;
        let cost: Vec<f64> = (0..n * n).map(|i| ((i / n) as f64 - (i % n) as f64).abs()).collect();
        assert_eq!(best_stop_order(&cost, n, &[3, 1, 4, 2], Some(5)), vec![1, 2, 3, 4]);
        let many: Vec<usize> = (1..12).rev().collect();
        let n = 13;
        let cost: Vec<f64> = (0..n * n).map(|i| ((i / n) as f64 - (i % n) as f64).abs()).collect();
        assert_eq!(best_stop_order(&cost, n, &many, Some(12)), (1..12).collect::<Vec<_>>());
    }
}
