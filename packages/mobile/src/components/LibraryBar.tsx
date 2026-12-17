import { Color } from "@shared/constants/Color";
import { FunctionComponent } from "react";
import {
    Image,
    ImageSourcePropType,
    Pressable,
    StyleSheet,
    Text,
    View,
} from "react-native";

/** The bar above Bloom Library. The library's site has no way back to the book list. */
export const LibraryBar: FunctionComponent<{
    title: string;
    onBack: () => void;
    onMyBooks: () => void;
}> = ({ title, onBack, onMyBooks }) => (
    <View style={styles.bar}>
        <IconButton
            label="Back"
            icon={require("../../assets/icons/arrow-back.png")}
            onPress={onBack}
        />
        <Text style={styles.title} numberOfLines={1}>
            {title}
        </Text>
        <IconButton
            label="My Books"
            icon={require("../../assets/icons/home.png")}
            onPress={onMyBooks}
        />
    </View>
);

const IconButton: FunctionComponent<{
    label: string;
    icon: ImageSourcePropType;
    onPress: () => void;
}> = ({ label, icon, onPress }) => (
    <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        style={styles.button}
        onPress={onPress}
    >
        <Image source={icon} style={styles.icon} />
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
    icon: { width: 24, height: 24 },
    title: {
        flex: 1,
        marginHorizontal: 12,
        color: "white",
        fontSize: 20,
        fontWeight: "500",
    },
});
