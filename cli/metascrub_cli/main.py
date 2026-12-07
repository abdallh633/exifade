"""Typer entry point for the ``metascrub`` command."""

import typer
from rich.console import Console

from metascrub_cli import __version__

app = typer.Typer(
    help="Scan photos for privacy-sensitive metadata and remove it.",
    no_args_is_help=True,
)
console = Console()


@app.callback()
def main() -> None:
    """MetaScrub command-line tool."""
    # An explicit callback keeps `version` as a named subcommand; without it,
    # Typer would run a lone command directly as the whole app.


@app.command()
def version() -> None:
    """Print the MetaScrub CLI version."""
    console.print(f"metascrub {__version__}")


if __name__ == "__main__":
    app()
