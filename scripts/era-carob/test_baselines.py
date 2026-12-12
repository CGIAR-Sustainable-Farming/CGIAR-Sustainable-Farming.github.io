"""Scientific edge cases; run with the generator's numpy/pandas/pyarrow environment."""
import unittest
from datetime import date
import numpy as np
from build_baselines import aggregate, reference_window, START


class BaselineTests(unittest.TestCase):
    def test_leap_endpoint(self):
        self.assertEqual(reference_window(date(2004, 2, 29), date(2004, 5, 1), 1991), (None, 'leap-day'))
        bounds, reason = reference_window(date(2004, 2, 29), date(2004, 5, 1), 1992)
        self.assertIsNone(reason)
        self.assertEqual(bounds[0], date(1992, 2, 29))

    def test_cross_year_and_long_trial(self):
        a, b = date(2003, 11, 1), date(2005, 1, 2)
        self.assertEqual(reference_window(a, b, 2018), ((date(2018, 11, 1), date(2020, 1, 2)), None))
        self.assertEqual(reference_window(a, b, 2019), (None, 'outside-reference'))

    def test_missing_value_does_not_become_zero(self):
        data = np.array([[1., 10., 20.], [2., np.nan, 22.], [3., 14., 24.]])
        valid = np.isfinite(data)
        prefix = np.vstack([np.zeros((1, 3)), np.cumsum(np.where(valid, data, 0), axis=0)])
        counts = np.vstack([np.zeros((1, 3), dtype=int), np.cumsum(valid, axis=0)])
        result = aggregate(prefix, counts, START, date(1950, 1, 4))
        self.assertEqual(result, {'days': 3, 'counts': [3, 2, 3], 'values': [6., None, 22.]})

    def test_inclusive_single_day_and_outside_history(self):
        prefix = np.array([[0., 0., 0.], [2., 12., 25.]])
        counts = np.array([[0, 0, 0], [1, 1, 1]])
        self.assertEqual(aggregate(prefix, counts, START, START)['values'], [2., 12., 25.])
        self.assertEqual(aggregate(prefix, counts, date(1950, 1, 1), START)['values'], [None, None, None])


if __name__ == '__main__':
    unittest.main()
