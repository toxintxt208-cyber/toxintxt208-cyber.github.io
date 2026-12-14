import assert from 'node:assert/strict';
import test from 'node:test';
import { createTimeline } from '../js/northline-timeline.js';

test('the full original exterior plays before the independent entrance, with no content', () => {
  const journey = createTimeline(5, true);
  assert.deepEqual(journey.sample(0), { state: 'exterior', exterior: 0 });
  assert.equal(journey.sample(1.4).state, 'orbiting');
  assert.deepEqual(journey.sample(2.75), { state: 'orbiting', exterior: 1 });
  assert.equal(journey.sample(3).state, 'entering');
  assert.equal(journey.sample(3, true).state, 'leaving');
  assert.equal(journey.sample(3).room, undefined);
});

test('the entrance starts directly when no original exterior is configured', () => {
  const journey = createTimeline(5, false);
  assert.deepEqual(journey.sample(0), { state: 'entering', leg: 0, phase: 0 });
  assert.equal(journey.stops.length, 5);
  assert.equal(journey.sample(journey.stops[0]).room, 0);
});

test('the copy finishes fading at the room boundary and holds the same camera', () => {
  const journey = createTimeline(5, false);
  const approaching = journey.sample(1.56);
  const reading = journey.sample(journey.stops[0]);
  const leaving = journey.sample(2.72);
  assert.ok(approaching.reveal > 0 && approaching.reveal < 1);
  assert.ok(leaving.reveal > 0 && leaving.reveal < 1);
  for (const frame of [approaching, reading, leaving]) {
    assert.equal(frame.leg, 0);
    assert.equal(frame.phase, 1);
  }
  assert.equal(journey.sample(2.75).room, undefined);
  assert.equal(journey.sample(2.75).state, 'between-offices');
  assert.equal(journey.sample(2.75).phase, 0);
});

test('all stops resolve to distinct rooms and take the same path in reverse', () => {
  const journey = createTimeline(5, true);
  for (const [room, stop] of journey.stops.entries()) {
    const frame = journey.sample(stop);
    assert.equal(frame.room, room);
    assert.equal(frame.reveal, 1);
    assert.deepEqual(journey.sample(stop, true), frame);
    if (!room) continue;
    const middle = stop - 1;
    const travelling = journey.sample(middle);
    assert.equal(travelling.state, 'between-offices');
    assert.equal(travelling.room, undefined);
    assert.deepEqual(journey.sample(middle, true), travelling);
  }
  assert.equal(journey.sample(journey.length).room, 4);
  assert.equal(journey.sample(journey.length).reveal, 1);
});
