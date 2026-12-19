import bookArrivalSound from "../assets/bookarrival.mp3";

/** The sound that the existing Bloom Reader plays when a book arrives. */
export function playArrivalSound() {
    new Audio(bookArrivalSound)
        .play()
        .catch((e) => console.warn("Could not play the arrival sound.", e));
}
