import { FunctionComponent } from "react";
import { BookList } from "./BookList/BookList";
import { UserMessages } from "./UserMessages";

export const Home: FunctionComponent = () => {
    return (
        <div>
            <BookList />
            <UserMessages />
        </div>
    );
};
