package edu.os.scheduler;

/** Immutable CPU-only process: integer arrival and burst times, no I/O blocking. */
public record ProcessSpec(String id, int arrival, int burst) {
    public ProcessSpec {
        if (id == null || id.isBlank() || id.length() > 24 || id.contains("\t") || id.contains("\n")) {
            throw new IllegalArgumentException("Process ID must be 1–24 characters without tabs or newlines.");
        }
        id = id.trim();
        if (arrival < 0 || arrival > 100000) {
            throw new IllegalArgumentException(id + ": arrival time must be between 0 and 100000.");
        }
        if (burst < 1 || burst > 100000) {
            throw new IllegalArgumentException(id + ": burst time must be between 1 and 100000.");
        }
    }
}
