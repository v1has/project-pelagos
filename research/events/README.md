# Tests on real events

Rules: [events-plan.md](../../docs/experiments/events-plan.md). Results: [events-results.md](../../docs/experiments/events-results.md).

    python research/events/fetch.py              # surveys, slicks, North Sea fields, tsunami times, sea depth: data/events
    python research/events/coast.py              # C; needs the runs of research/oil
    python research/events/slicks.py             # N
    python research/events/slicks_openoil.py     # N, in OpenDrift's environment
    python research/events/waves.py              # T

Sources: NOAA NCEI 0163818 (US government); NORSE2015, doi:10.18710/OXBB8M (CC0); NCEI/WDS Global Historical Tsunami Database, doi:10.7289/V5PN93H7; SRTM15+ (Tozer et al. 2019).
