"""Parser for `pi-phase status` output, shared by dev-doctor, bin_sweep and docker-guardian."""
from contextlib import contextmanager
import fcntl
import os
from pathlib import Path
import re

IDLE = 'pi-phase: no active phases'
# Line shape written by pi_phase.py: <head> elapsed=<N>s <state>[ fast][ policy=<p>][ source=<s>][ nested=<kind,...>]
# where <state> is running | orphan-group | draining pids=<n,...|none>[ orphan-group]. Draining phases still hold
# their worktree, so they are active. nested lists the kinds of the phases running inside this one, in its slot.
# Only these trailing fields are accepted; anything else makes the line malformed.
ACTIVE = re.compile(r'^pi-phase: (?P<kind>\S+) (?P<head>.*?)elapsed=(?P<elapsed>\d+)s '
                    r'(?P<state>running|orphan-group|draining pids=(?P<pids>\d+(?:,\d+)*|none)(?P<drain_orphan> orphan-group)?)(?P<fast> fast)?'
                    r'(?: policy=(?P<policy>[\w.:-]+))?(?: source=(?P<source>[\w.:-]+))?'
                    r'(?: nested=(?P<nested>\w+(?:,\w+)*))?$')


def active_phases(text):
    """Active phases as dicts, [] when idle, None when the status is unavailable or unparseable."""
    if text is None:
        return None
    lines = text.splitlines()
    active = []
    for line in lines:
        match = ACTIVE.match(line)
        if match:
            # The label comes first and may itself contain "pid=.. cwd=.."; the real
            # fields are the last ones, so take the final match (greedy prefix).
            cwd = re.search(r'^.*\bpid=\S+ cwd=(.+?)\s*$', match['head'])
            state = match['state']
            draining = state.startswith('draining')
            pids = match['pids']
            active.append(dict(kind=match['kind'], state='draining' if draining else state,
                               cwd=cwd[1] if cwd else None, fast=bool(match['fast']),
                               policy=match['policy'], source=match['source'],
                               nested=match['nested'].split(',') if match['nested'] else [],
                               pids=[int(pid) for pid in pids.split(',')] if pids and pids != 'none' else [],
                               orphan=state == 'orphan-group' or bool(match['drain_orphan'])))
        elif line.startswith('pi-phase: ') and ' elapsed=' in line:
            return None  # an active-looking line we cannot read: state is unknown
    if active:
        return active
    return [] if IDLE in lines else None


@contextmanager
def image_removal(pi_phase):
    """Hold pi-phase's image guard while one image is checked and removed; yields False when it is not available.

    Check the active phases inside the block. An integration phase shows itself in the status first and then waits
    for the guard before its command starts, so either this check sees it, or the removal is done when it starts.
    """
    fd = None
    try:
        state = (Path(pi_phase).resolve().parent.parent / 'pi-phase' / 'pi_phase.py').resolve().parent / 'state'
        state.mkdir(mode=0o700, parents=True, exist_ok=True)
        fd = os.open(state / 'images.guard', os.O_RDWR | os.O_CREAT, 0o600)
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        held = True
    except OSError:
        held = False
    try:
        yield held
    finally:
        if fd is not None:
            os.close(fd)
