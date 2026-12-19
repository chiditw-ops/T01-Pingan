"""Self-contained release checks. Never send test photos to external services."""
import secrets
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_provider import PHOTO
from provider import Provider, _test_image
import server


class Competition(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.store = server.Store(Path(self.temp.name)/'isolated')
        self.admin = self.store.call('setup', dict(code=self.store.setup_code, name="admin",
                                     password=secrets.token_hex(21)), "")["_cookie"]
        self.cfg = self.call("save", url="https://example.invalid/v1", model="vision",
                             key="", scope="cloud", revision="")
        self.rev = self.cfg["revision"]

    def call(self, action, **args):
        return self.store.call("provider", dict(action=action, args=args), self.admin)

    def test_persisted_cloud_profile_does_not_authorize_upload(self):
        self.assertTrue(self.cfg["competition"])
        self.assertTrue(self.call("profiles")["competition"])
        provider = Provider(self.store.folder)
        self.assertTrue(provider.get()["competition"])
        with patch("provider._request") as post:
            for ids in ([6], [1,2,3,4,5,6]):
                with self.assertRaisesRegex(ValueError,"赛事离线"):
                    provider.review(self.rev, PHOTO, ids)
                with self.assertRaises(server.Reject) as err:
                    self.call("review", revision=self.rev, projects=ids, image=PHOTO)
                self.assertEqual(err.exception.status,403)
            post.assert_not_called()

    def test_probe_never_takes_browser_photos(self):
        with patch("provider._request", return_value="Left red. Right blue.") as post:
            with self.assertRaises(server.Reject):
                self.call("test",revision=self.rev,image=PHOTO)
            with self.assertRaises(server.Reject):
                self.call("review",revision=self.rev,image=PHOTO,projects=[2],competition=False)
            post.assert_not_called()
            self.assertIn("顺序正确",self.call("test", revision=self.rev)["message"])
            self.assertEqual(post.call_count,1)
            self.assertEqual(post.call_args.args[3]["messages"][0]["content"][1]["image_url"]["url"],_test_image())

    def test_activation_change_invalidates_previous_grant(self):
        local=self.call("save", url="http://127.0.0.1:1234/v1", model="vl", key="",
                        scope="local", revision=self.rev)
        self.call("save",url=self.cfg["url"],model=self.cfg["model"],key=None,
                  scope="cloud",revision=local["revision"])
        with patch("provider._request") as post:
            with self.assertRaises(server.Reject):
                self.call("review",revision=local["revision"],projects=[3],image=PHOTO)
            post.assert_not_called()

    def test_non_contest_policy_is_process_only(self):
        external=Provider(self.store.folder,allow_cloud_review=True)
        self.assertFalse(external.get()["competition"])
        with patch("provider._request",return_value='{"items":[{"project":1,"verdict":"clear","reason":"test"}]}') as mock:
            self.assertEqual(external.review(self.rev,PHOTO,[1])["items"][0]["project"],1)
            self.assertEqual(mock.call_count,1)
        self.assertTrue(Provider(self.store.folder).get()["competition"])


if __name__ == '__main__':
    unittest.main()
