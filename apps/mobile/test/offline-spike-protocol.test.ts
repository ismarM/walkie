import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseViewerEvent } from '../src/offline-spike/protocol';

describe('F8-0 spike: WebView message validation (untrusted input)', () => {
  it('accepts well-formed events', () => {
    assert.deepEqual(parseViewerEvent('{"type":"ready"}'), {type: 'ready'});
    assert.deepEqual(parseViewerEvent('{"type":"tile-request","id":1,"z":12,"x":2197,"y":1444}'), {type: 'tile-request', id: 1, z: 12, x: 2197, y: 1444});
    assert.equal(parseViewerEvent('{"type":"fps","fps":58.2,"worstFrameMs":40,"frames":116,"mode":"3d","pitch":62}')?.type, 'fps');
  });
  it('rejects malformed, out-of-range and path-traversal-like tile requests', () => {
    for (const raw of ['', 'nope', '[]', 'null', '{"type":"x"}', '{"type":"tile-request","id":1,"z":99,"x":0,"y":0}', '{"type":"tile-request","id":1,"z":2,"x":9,"y":0}',
      '{"type":"tile-request","id":1,"z":"12","x":1,"y":1}', '{"type":"tile-request","id":-1,"z":3,"x":1,"y":1}', '{"type":"tile-request","id":1,"z":3,"x":1.5,"y":1}',
      '{"type":"fps","fps":"x","worstFrameMs":1,"frames":1,"mode":"3d","pitch":1}', 'x'.repeat(5000)]) assert.equal(parseViewerEvent(raw), null, raw.slice(0, 40));
  });
  it('truncates long error messages', () => assert.equal((parseViewerEvent(JSON.stringify({type: 'engine-error', message: 'a'.repeat(900)})) as {message: string}).message.length, 300));
});
