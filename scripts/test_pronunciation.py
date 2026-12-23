import unittest
from pronunciation import for_daniela, speech_input


class Pronunciation(unittest.TestCase):
    def test_chess_terms(self):
        line = "ˌenrokˈaste, la tˈore atˈaka al peˈon ðel riβˈal."
        self.assertEqual(for_daniela(line), "ˌenrrokˈaste, la tˈorre atˈaka al pˌeˈon ðel rriβˈal.")
        self.assertEqual(for_daniela("peˈones tˈores riβˈales peˈom"), "pˌeˈones tˈorres rriβˈales pˌeˈom")
        self.assertEqual(for_daniela("ˌenrokˈo ˌenrokˈaɾ"), "ˌenrrokˈo ˌenrrokˈaɾ")

    def test_tu_peon(self):
        self.assertEqual(speech_input("Fijate en tu peón.", ["fixˈate en tu peˈon."]),
                         ["[[fixˈate en tu pˌeˈon.]]"])

    def test_strong_r(self):
        self.assertEqual(speech_input("El rey se alejó.", ["el rˈei se alexˈo."]),
                         ["[[el rrˈei se alexˈo.]]"])
        self.assertEqual(for_daniela("respˈwesta pˈaɾa rˈei tˈorre"),
                         "rrespˈwesta pˈaɾa rrˈei tˈorre")

    def test_preserve_sentence_boundaries(self):
        self.assertEqual(speech_input("Enrocaste. Mirá.", ["ˌenrokˈaste.", "miɾˈa."]),
                         ["[[ˌenrrokˈaste.]]", "[[miɾˈa.]]"])
        self.assertEqual(speech_input("Mirá tu alfil.", []), ["Mirá tu alfil."])
        with self.assertRaises(ValueError):
            speech_input("El rival.", ["el diβˈal."])


if __name__ == "__main__":
    unittest.main()
