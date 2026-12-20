# CLAUDE.md

- Before handing the person steps to check a change in Obsidian, install the build under check with `mise run vault:install` without asking, so the vault does not hold an older build, and tell them to turn the plugin off and on again so Obsidian loads it.
- Write a pull request's title as a Conventional Commit, and each commit's subject too: the title becomes the squashed subject on `main`, from which release-please picks the next version and writes the changelog, and a merge from GitHub's page takes a one-commit pull request's subject from its commit.
