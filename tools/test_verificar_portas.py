import unittest

from verificar_portas import problems


class Ports(unittest.TestCase):
    def test_accepts_https_and_loopback(self):
        self.assertEqual(problems('    ports: ["127.0.0.1:8080:80", "8443:443"]  # note'), [])

    def test_refuses_what_is_open_to_the_network(self):
        for line in ('ports: ["8080:80"]', 'ports: ["8787:8787"]', 'ports: ["0.0.0.0:8080:80"]', 'ports: [8787]',
                     'ports:', 'network_mode: host'):
            self.assertEqual(len(problems(line)), 1, line)


if __name__ == '__main__':
    unittest.main()
