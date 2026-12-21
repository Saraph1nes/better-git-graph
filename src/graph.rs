use super::Commit;
use serde::Serialize;
use std::collections::{HashMap, HashSet};

#[derive(Serialize)]
pub struct Row {
    column: usize,
    color: usize,
    incoming: bool,
    // Between this node's center and the next row's top edge.
    edges: Vec<(usize, usize, usize)>,
}

pub fn layout(commits: &[Commit]) -> Vec<Row> {
    let visible: HashSet<_> = commits.iter().map(|c| &c.hash).collect();
    let mut lanes: Vec<(&String, usize)> = Vec::new();
    let mut palette = 0..;
    let mut rows = vec![];
    for commit in commits {
        let existing = lanes.iter().position(|(id, _)| *id == &commit.hash);
        let column = existing.unwrap_or(lanes.len());
        let color = existing
            .map(|i| lanes[i].1)
            .unwrap_or_else(|| palette.next().unwrap());
        let mut next = lanes.clone();
        if existing.is_some() {
            next.remove(column);
        }
        // Filters may hide parents. Never draw a connection to an unrelated match.
        let mut edges = vec![];
        for (index, parent) in commit.parents.iter().enumerate() {
            if !visible.contains(parent) {
                continue;
            }
            let target = next
                .iter()
                .position(|(id, _)| *id == parent)
                .unwrap_or_else(|| {
                    let slot = if index == 0 { column } else { next.len() };
                    let tint = if index == 0 {
                        color
                    } else {
                        palette.next().unwrap()
                    };
                    next.insert(slot, (parent, tint));
                    slot
                });
            // When two paths converge, keep the original trunk's color.
            if index == 0 {
                next[target].1 = next[target].1.min(color);
            }
            edges.push((
                column,
                target,
                if index == 0 { color } else { next[target].1 },
            ));
        }
        let positions: HashMap<_, _> = next
            .iter()
            .enumerate()
            .map(|(i, (id, _))| (*id, i))
            .collect();
        for (i, (id, tint)) in lanes.iter().enumerate() {
            if i != column {
                let j = positions[id];
                edges.push((i, j, *tint));
            }
        }
        rows.push(Row {
            column,
            color,
            incoming: existing.is_some(),
            edges,
        });
        lanes = next;
    }
    rows
}
