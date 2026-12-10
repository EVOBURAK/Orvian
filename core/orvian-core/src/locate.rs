//! Konumu rotaya oturtma (`src/routing/engine.ts` `locate`): navigasyonda her GPS güncellemesinde çalışır.
//! Rota bir kez yüklenir (birikimli mesafe + 48 parçalık sınır kutuları), sonra her konum için yalnız arama yapılır.
//! JS sürümüyle aynı kurallar: önce ipucu çevresi (-20 … +400 parça), uzaksa en yakın kutudan başlayıp tüm rota;
//! geriye ve hızla açıklanamayan ileri sıçrama cezası, gidiş yönüne ters parça cezası, eşitlikte erken parça.

use crate::geo::{bearing_between, distance_meters, project_on_segment, Point};

const BLOCK_SIZE: usize = 48;

struct Block {
    start: usize,
    end: usize,
    min_lat: f64,
    max_lat: f64,
    min_lon: f64,
    max_lon: f64,
}

pub struct Route {
    coords: Vec<Point>,
    cumulative: Vec<f64>,
    blocks: Vec<Block>,
}

impl Route {
    pub fn new(coords: Vec<Point>) -> Self {
        let mut cumulative = Vec::with_capacity(coords.len().max(1));
        cumulative.push(0.0);
        for i in 1..coords.len() {
            cumulative.push(cumulative[i - 1] + distance_meters(coords[i - 1], coords[i]));
        }
        let mut blocks = Vec::new();
        let mut start = 0;
        while start + 1 < coords.len() {
            let end = (start + BLOCK_SIZE).min(coords.len() - 1);
            let (mut min_lat, mut min_lon) = (coords[start].latitude, coords[start].longitude);
            let (mut max_lat, mut max_lon) = (min_lat, min_lon);
            for p in &coords[start + 1..=end] {
                min_lat = min_lat.min(p.latitude);
                max_lat = max_lat.max(p.latitude);
                min_lon = min_lon.min(p.longitude);
                max_lon = max_lon.max(p.longitude);
            }
            blocks.push(Block { start, end, min_lat, max_lat, min_lon, max_lon });
            start += BLOCK_SIZE;
        }
        Self { coords, cumulative, blocks }
    }

    pub fn len(&self) -> usize {
        self.coords.len()
    }
}

/// `previous_along`, `heading`, `seconds`: yoksa NaN (JS'deki undefined).
pub struct Context {
    pub previous_along: f64,
    pub heading: f64,
    pub speed: f64,
    pub seconds: f64,
}

#[derive(Debug, Clone, Copy)]
pub struct Located {
    pub segment: usize,
    pub t: f64,
    pub distance: f64,
    pub point: Point,
}

struct Search<'a> {
    route: &'a Route,
    point: Point,
    previous: Option<f64>,
    heading: Option<f64>,
    reach: f64,
    longitude_scale: f64,
    min_lat: f64,
    max_lat: f64,
    min_lon: f64,
    max_lon: f64,
    best: Located,
    best_score: f64,
    prefer_earlier_tie: bool,
}

impl Search<'_> {
    fn run(&mut self, from: usize, to: usize) {
        let coords = &self.route.coords;
        let cumulative = &self.route.cumulative;
        for index in from..to {
            let (a, b) = (coords[index], coords[index + 1]);
            if (a.latitude < self.min_lat && b.latitude < self.min_lat) || (a.latitude > self.max_lat && b.latitude > self.max_lat)
                || (a.longitude < self.min_lon && b.longitude < self.min_lon) || (a.longitude > self.max_lon && b.longitude > self.max_lon) {
                continue;
            }
            let projected = project_on_segment(self.point, a, b);
            let earlier_tie = self.prefer_earlier_tie && index < self.best.segment;
            if projected.distance > self.best_score || (projected.distance == self.best_score && !earlier_tie) {
                continue;
            }
            let mut score = projected.distance;
            if let Some(previous) = self.previous {
                let along = cumulative[index] + (cumulative[index + 1] - cumulative[index]) * projected.t;
                let delta = along - previous;
                if delta < -40.0 {
                    score += ((-delta - 40.0) * 0.6).min(250.0);
                } else if delta > self.reach {
                    score += ((delta - self.reach) * 0.15).min(250.0);
                }
            }
            if let Some(heading) = self.heading {
                if cumulative[index + 1] - cumulative[index] > 2.0 {
                    let bearing = bearing_between(a, b);
                    if (((heading - bearing + 540.0) % 360.0) - 180.0).abs() > 100.0 {
                        score += 70.0;
                    }
                }
            }
            if score < self.best_score || (score == self.best_score && earlier_tie) {
                self.best = Located { segment: index, t: projected.t, distance: projected.distance, point: projected.point };
                self.best_score = score;
                let max_distance = score + 1e-6;
                let latitude_margin = max_distance / 110_540.0;
                let longitude_margin = max_distance / self.longitude_scale;
                self.min_lat = self.point.latitude - latitude_margin;
                self.max_lat = self.point.latitude + latitude_margin;
                self.min_lon = self.point.longitude - longitude_margin;
                self.max_lon = self.point.longitude + longitude_margin;
            }
        }
    }

    fn run_block(&mut self, block: usize, start: usize, end: usize) {
        let (b_start, b_end) = (self.route.blocks[block].start, self.route.blocks[block].end);
        if b_start < start { self.run(b_start, start.min(b_end)); }
        if b_end > end { self.run(end.max(b_start), b_end); }
    }
}

pub fn locate(route: &Route, point: Point, hint: usize, context: &Context) -> Located {
    let coords = &route.coords;
    let speed = if context.speed.is_nan() { 0.0 } else { context.speed.max(0.0) };
    let seconds = if context.seconds.is_nan() { 1.0 } else { context.seconds };
    let reach = (speed * seconds.max(1.0) * 2.0 + 80.0).max(150.0);
    let heading = if !context.heading.is_nan() && context.heading >= 0.0 && speed > 3.0 { Some(context.heading) } else { None };
    let longitude_scale = 111_320.0 * (point.latitude * std::f64::consts::PI / 180.0).cos().abs();
    let mut search = Search {
        route,
        point,
        previous: if context.previous_along.is_nan() { None } else { Some(context.previous_along) },
        heading,
        reach,
        longitude_scale,
        min_lat: f64::NEG_INFINITY,
        max_lat: f64::INFINITY,
        min_lon: f64::NEG_INFINITY,
        max_lon: f64::INFINITY,
        best: Located { segment: 0, t: 0.0, distance: f64::INFINITY, point: coords.first().copied().unwrap_or(point) },
        best_score: f64::INFINITY,
        prefer_earlier_tie: false,
    };
    if coords.len() < 2 {
        return search.best;
    }
    let last = coords.len() - 1;
    let start = hint.saturating_sub(20);
    let end = last.min(hint + 400);
    search.run(start.min(end), end);
    if search.best.distance > 120.0 && (start > 0 || end < last) {
        let mut closest: Option<usize> = None;
        let mut closest_distance_squared = f64::INFINITY;
        for (i, block) in route.blocks.iter().enumerate() {
            if block.start >= start && block.end <= end { continue; }
            let dy = (block.min_lat - point.latitude).max(point.latitude - block.max_lat).max(0.0) * 110_540.0;
            let dx = (block.min_lon - point.longitude).max(point.longitude - block.max_lon).max(0.0) * longitude_scale;
            let distance_squared = dx * dx + dy * dy;
            if distance_squared >= closest_distance_squared { continue; }
            closest = Some(i);
            closest_distance_squared = distance_squared;
        }
        if let Some(c) = closest {
            let local_score = search.best_score;
            search.run_block(c, start, end);
            search.prefer_earlier_tie = search.best_score < local_score;
        }
        for i in 0..route.blocks.len() {
            let block = &route.blocks[i];
            if Some(i) == closest || block.max_lat < search.min_lat || block.min_lat > search.max_lat
                || block.max_lon < search.min_lon || block.min_lon > search.max_lon {
                continue;
            }
            search.run_block(i, start, end);
        }
    }
    search.best
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn duz_yola_oturtma() {
        let coords: Vec<Point> = (0..200).map(|i| Point::new(38.6, 27.4 + i as f64 * 0.001)).collect();
        let route = Route::new(coords);
        let ctx = Context { previous_along: f64::NAN, heading: f64::NAN, speed: 0.0, seconds: f64::NAN };
        let hit = locate(&route, Point::new(38.6001, 27.4505), 0, &ctx);
        assert_eq!(hit.segment, 50);
        assert!((hit.distance - 11.054).abs() < 0.01, "{}", hit.distance);
        // İpucu uzaktayken de bulunur (tüm rota taraması).
        let far = locate(&route, Point::new(38.6, 27.5905), 0, &ctx);
        assert_eq!(far.segment, 190);
    }
}
