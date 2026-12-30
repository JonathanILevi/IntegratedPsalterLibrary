import { describe, expect, it } from 'vitest';
import { normalizeString } from '../src/normalize/index.js';

function checkNormalized(input: string, expected: string): void {
  expect(normalizeString(input), `normalize "${input}"`).toBe(expected);
}

describe('selection normalize', () => {
  it('matches all Rust selection_normalize cases', () => {
    checkNormalized('Psalm 7-8:2', 'Psalm 7 - 8:2');
    checkNormalized('Psalm 3:7-5:6', 'Psalm 3:7 - 5:6');
    checkNormalized('Psalm 16:6-11; Isaac', 'Psalm 16:6-11˙; Isaac');
    checkNormalized('Psalm 16:6-11˙; Isaac', 'Psalm 16:6-11˙; Isaac');
    checkNormalized('Psalm 16:6-end', 'Psalm 16:6-11˙');
    checkNormalized('Psalm 119:169-end', 'Psalm 119:169-176˙');
    checkNormalized('Psalm 1:1-end', 'Psalm 1');
    checkNormalized('psalm 16-17:2 isaac', 'Psalm 16 - 17:2; Isaac');
    checkNormalized('psalms 2, 7-8:2', 'Psalm 2, Psalm 7 - 8:2');
    checkNormalized('Psalm 3: 7-end; Psalm 4: 1-end; Psalm 5: 1-6', 'Psalm 3:7 - 5:6');
    checkNormalized('Psalm 3:7 - 5:6', 'Psalm 3:7 - 5:6');
    checkNormalized('Psalms 2, 5:1-2', 'Psalms 2, 5:1-2');
    checkNormalized('Psalm 23 1-3, 5-end', 'Psalm 23:1-3,5-6˙');
    checkNormalized('Psalm 5:2', 'Psalm 5:2');
    checkNormalized('Psalm 119 (Part 4)', 'Psalm 119: Part 4');
    checkNormalized('Psalms 119 p1', 'Psalm 119: Part 1');
    checkNormalized('Psalm 1; Psalm 2; Psalm 3', 'Psalms 1 - 3');
    checkNormalized('Psalm 1 - 3', 'Psalms 1 - 3');
    checkNormalized('Psalm 119 Parts 1, 2, 3', 'Psalm 119: Parts 1-3');
    checkNormalized('Psalm 119 Parts 1-3', 'Psalm 119: Parts 1-3');
    checkNormalized('Psalm 119 p1-3', 'Psalm 119: Parts 1-3');
    checkNormalized('Tune Belmont', 'Belmont');
    checkNormalized('Psalm 7:-6', 'Psalm 7: -6');
    checkNormalized('23:1- ; Belmont', 'Psalm 23:1- ; Belmont');
    checkNormalized('23:-3 ; Belmont', 'Psalm 23: -3; Belmont');
    checkNormalized('23:- ; Belmont', 'Psalm 23: - ; Belmont');
    checkNormalized('Psalm 23:1- Psalm 24; Belmont', 'Psalm 23:1- , Psalm 24; Belmont');
    checkNormalized('Psalm ; Belmont', 'Psalm ; Belmont');
    checkNormalized('Psalm - ; ', 'Psalm : - ; ');
    checkNormalized('Psalm ', 'Psalm ');
    checkNormalized('Psalm :1-4', 'Psalms 1 - 4');
    checkNormalized('Psalm 23:1-4; Isaac', 'Psalm 23:1-4; Isaac');
    checkNormalized('Psalm 23; Belmont #2', 'Psalm 23; Belmont #2');
    checkNormalized('Psalm 23:1; The Old 100th #123', 'Psalm 23:1; The Old 100th #123');
    checkNormalized('Psalm 23; #5', 'Psalm 23; #5');
    checkNormalized('Psalm 23:2-24:7', 'Psalm 23:2 - 24:7');
    checkNormalized('Psalm 5: 1-3,7,12; Abbey Irish', 'Psalm 5:1-3,7,12˙; Abbey <Irish>');
    checkNormalized(
      'Psalms 8:3-9:10, Psalm 15:3-4; Belmont',
      'Psalm 8:3 - 9:10, Psalm 15:3-4; Belmont',
    );
    checkNormalized(
      'Psalm 15:3-4, 8:3 - 9:10; Belmont',
      'Psalm 15:3-4, Psalm 8:3 - 9:10; Belmont',
    );
    checkNormalized(
      'Psalm 1:2 - 3:5, 8:3 - 9:10; Belmont',
      'Psalm 1:2 - 3:5, Psalm 8:3 - 9:10; Belmont',
    );
    checkNormalized('Psalms 5,7,8,2-3; Belmont', 'Psalms 5, 7, 8, 2 - 3; Belmont');
    checkNormalized(
      'Psalms 5,7,8,2-3,7:1-2; Belmont',
      'Psalms 5, 7, 8, 2 - 3, Psalm 7:1-2; Belmont',
    );
    checkNormalized('Psalm 29:1-8Belmont', 'Psalm 29:1-8; Belmont');
    checkNormalized('Psalm 23:2-5˙; Belmont Irish', 'Psalm 23:2-5; Belmont <Irish>');

    checkNormalized('Psalm 1:all', 'Psalm 1');
    checkNormalized('Psalm 23 all', 'Psalm 23');
    checkNormalized('Psalm 23: all; Belmont', 'Psalm 23; Belmont');
    checkNormalized('Psalm 23: 1-3, all', 'Psalm 23:1-3,1-6˙');
    checkNormalized('Psalm 3: 7-end; Psalm 4: all; Psalm 5: 1-6', 'Psalm 3:7 - 5:6');
    checkNormalized('Psalm 100 (LM): all', 'Psalm 100a');
    checkNormalized('Psalm 100: all; Ernan', 'Psalm 100a; Ernan');
    checkNormalized('Psalm 100: 1-2, all; Ernan', 'Psalm 100a:1-2,1-5˙; Ernan');
    checkNormalized('Psalm 23; All Saints New', 'Psalm 23; All Saints New');
  });

  it('normalizes version by metre, tune, and sibling portions', () => {
    checkNormalized('Psalm 100 (LM)', 'Psalm 100a');
    checkNormalized('Psalm 100 (CM)', 'Psalm 100b');
    checkNormalized('Psalm 100 (PM)', 'Psalm 100a');
    checkNormalized('Psalm 102 (CM)', 'Psalm 102a');
    checkNormalized('Psalm 102 (LM)', 'Psalm 102b');
    checkNormalized('Psalm 102 (PM)', 'Psalm 102b');
    checkNormalized('Psalm 25 (SM)', 'Psalm 25a');
    checkNormalized('Psalm 25 (CM)', 'Psalm 25b');
    checkNormalized('Psalm 25 1-2 (CM)', 'Psalm 25b:1-2');
    checkNormalized('Psalm 45 (CM)', 'Psalm 45a');
    checkNormalized('Psalm 45 (SM)', 'Psalm 45b');
    checkNormalized('Psalm 124 (CM)', 'Psalm 124a');
    checkNormalized('Psalm 124 (PM)', 'Psalm 124b');
    checkNormalized('Psalm 6 (LM)', 'Psalm 6a');
    checkNormalized('Psalm 6 (CM)', 'Psalm 6b');
    checkNormalized('Psalm 100 LM: 1-4', 'Psalm 100a:1-4');
    checkNormalized('Psalm 100; Ernan', 'Psalm 100a; Ernan');
    checkNormalized('Psalm 100; Kilmarnock', 'Psalm 100b; Kilmarnock');
    checkNormalized('Psalm 1, 100', 'Psalms 1, 100b');
    checkNormalized('Psalm 100a, 102', 'Psalms 100a, 102b');
  });
});
