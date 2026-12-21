import { FunctionComponent } from "react";
import { BookList } from "./BookList/BookList";
import { UserMessages } from "./UserMessages";

interface HomeProps {
    booksUrlRoot: string;
}

export const Home: FunctionComponent<HomeProps> = () => {
    return (
        <div>
            <BookList />
            <UserMessages />
        </div>
    );
};
