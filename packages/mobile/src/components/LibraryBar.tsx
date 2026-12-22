import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { Color } from "bloom-reader-shared/constants/Color";
import { ComponentProps, FunctionComponent } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

/** The bar above Bloom Library. The library's site has no way back to the book list. */
export const LibraryBar: FunctionComponent<{
    title: string;
    onBack: () => void;
    onMyBooks: () => void;
}> = ({ title, onBack, onMyBooks }) => (
    <View style={styles.bar}>
        <IconButton
            label="Back"
            icon="arrow-back"
            onPress={onBack}
        />
        <Text style={styles.title} numberOfLines={1}>
            {title}
        </Text>
        <IconButton
            label="My Books"
            icon="home"
            onPress={onMyBooks}
        />
    </View>
);

const IconButton: FunctionComponent<{
    label: string;
    icon: ComponentProps<typeof MaterialIcons>["name"];
    onPress: () => void;
}> = ({ label, icon, onPress }) => (
    <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        style={styles.button}
        onPress={onPress}
    >
        <MaterialIcons name={icon} size={24} color="white" />
    </Pressable>
);

const styles = StyleSheet.create({
    bar: {
        height: 56,
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 4,
        backgroundColor: Color.primary,
    },
    button: {
        width: 48,
        height: 48,
        alignItems: "center",
        justifyContent: "center",
    },
    title: {
        flex: 1,
        marginHorizontal: 12,
        color: "white",
        fontSize: 20,
        fontWeight: "500",
    },
});
