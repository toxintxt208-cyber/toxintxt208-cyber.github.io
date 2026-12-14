const arrivalDistance = 1.5;
const roomDistance = 1.25;
const moveDistance = 1.05;
const revealDistance = 0.22;
const exteriorDistance = 2.8;
const exteriorHold = 0.15;
const clamp = (value) => Math.max(0, Math.min(1, value));
const smooth = (value) => value * value * (3 - 2 * value);

// Distances are in viewport heights. Only the position on the track determines the frame.
export function createTimeline(roomCount, hasExterior) {
  const exteriorEnd = hasExterior ? exteriorDistance : 0;
  const rooms = Array.from({ length: roomCount }, (_, room) => {
    const start = exteriorEnd + arrivalDistance + room * (roomDistance + moveDistance);
    return { start, end: start + roomDistance };
  });
  const length = rooms.at(-1).end;

  return {
    length,
    stops: rooms.map(({ start }) => start + roomDistance / 2),
    sample(distance, backwards = false) {
      const point = Math.min(length, Math.max(0, distance));
      if (point < exteriorEnd) {
        const exterior = clamp(point / (exteriorEnd - exteriorHold));
        return { state: exterior < 0.16 ? 'exterior' : 'orbiting', exterior };
      }
      for (let room = 0; room < rooms.length; room++) {
        const { start, end } = rooms[room];
        if (point < start) {
          const from = room ? rooms[room - 1].end : exteriorEnd;
          const state = room ? 'between-offices' : backwards ? 'leaving' : 'entering';
          return { state, leg: room, phase: smooth(clamp((point - from) / (start - from))) };
        }
        if (point < end || room === rooms.length - 1) {
          const entrance = clamp((point - start) / revealDistance);
          const exit = room === rooms.length - 1 ? 1 : clamp((end - point) / revealDistance);
          return { state: 'office', room, leg: room, phase: 1, reveal: smooth(Math.min(entrance, exit)) };
        }
      }
    }
  };
}
